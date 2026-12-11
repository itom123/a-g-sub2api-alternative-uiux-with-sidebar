package main

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"sync/atomic"
	"syscall"
	"testing"
	"testing/synctest"
	"time"
)

func closeForTest(t *testing.T, closer io.Closer) {
	t.Helper()
	if err := closer.Close(); err != nil && !errors.Is(err, net.ErrClosed) {
		t.Errorf("close failed: %v", err)
	}
}

func TestShutdownGraceBounds(t *testing.T) {
	for _, tc := range []struct {
		raw     string
		seconds int64
	}{
		{"", 5}, {"bad", 5}, {"1.5", 5}, {"99999999999999999999999", 5},
		{"-1", 5}, {"0", 5}, {"4", 5}, {"5", 5}, {" 60 ", 60}, {"600", 600}, {"601", 600},
	} {
		t.Run(tc.raw, func(t *testing.T) {
			if got := parseShutdownGrace(tc.raw); got != time.Duration(tc.seconds)*time.Second {
				t.Fatalf("got %s, want %ds", got, tc.seconds)
			}
		})
	}
}

func TestSuccessorBindWaitsForPredecessorEarlyStop(t *testing.T) {
	old, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer closeForTest(t, old)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	bound := make(chan net.Listener, 1)
	errors := make(chan error, 1)
	go func() {
		ln, err := retryListen(ctx, old.Addr().String(), net.Listen, time.Millisecond)
		if err != nil {
			errors <- err
			return
		}
		bound <- ln
	}()
	select {
	case <-bound:
		t.Fatal("successor bound while predecessor still serving")
	case err := <-errors:
		t.Fatal(err)
	case <-time.After(20 * time.Millisecond):
	}
	closeForTest(t, old) // Only after the predecessor's early-stop barrier.
	select {
	case ln := <-bound:
		closeForTest(t, ln)
	case err := <-errors:
		t.Fatal(err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
}

func TestHTTPDrainRetainsLateRequestSupport(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	entered, finish := make(chan struct{}), make(chan struct{})
	var late atomic.Bool
	server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(entered)
		<-finish
		if late.Load() {
			t.Error("request support stopped before drain")
		}
		if _, err := io.WriteString(w, "complete"); err != nil {
			t.Errorf("response write failed: %v", err)
		}
	})}
	go func() {
		if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			t.Errorf("serve failed: %v", err)
		}
	}()
	defer closeForTest(t, server)
	response := make(chan string, 1)
	go func() {
		r, err := http.Get("http://" + listener.Addr().String())
		if err != nil {
			response <- err.Error()
			return
		}
		defer closeForTest(t, r.Body)
		b, err := io.ReadAll(r.Body)
		if err != nil {
			response <- err.Error()
			return
		}
		response <- string(b)
	}()
	<-entered
	cleanup := &applicationCleanup{early: func() {}, late: func() { late.Store(true) }}
	cleanup.StopEarly()
	drained := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		drained <- server.Shutdown(ctx)
	}()
	close(finish)
	if got := <-response; got != "complete" {
		t.Fatal(got)
	}
	if err := <-drained; err != nil {
		t.Fatal(err)
	}
	cleanup.Close()
	if !late.Load() {
		t.Fatal("late cleanup missing")
	}
}

func TestBindRetriesOnlyAddressInUse(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		for _, retryable := range []bool{false, true} {
			var calls int
			other := errors.New("fixture permission failure")
			ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
			listen := func(_, _ string) (net.Listener, error) {
				calls++
				if retryable && calls == 1 {
					return nil, &net.OpError{Err: syscall.EADDRINUSE}
				}
				return nil, other
			}
			_, err := retryListen(ctx, "fixture.test:8080", listen, time.Millisecond)
			cancel()
			want := 1
			if retryable {
				want = 2
			}
			if calls != want || !errors.Is(err, other) {
				t.Fatalf("retryable=%v calls=%d err=%v", retryable, calls, err)
			}
		}
	})
}

func TestBindRetryDeadline(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Millisecond)
		defer cancel()
		_, err := retryListen(ctx, "fixture.test:8080", func(_, _ string) (net.Listener, error) {
			return nil, &net.OpError{Err: syscall.EADDRINUSE}
		}, time.Millisecond)
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("got %v", err)
		}
	})
}

func TestEarlyStopBoundAndLateOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		blocked := make(chan struct{})
		completed := make(chan struct{})
		var early, late atomic.Int32
		c := &applicationCleanup{
			early: func() {
				early.Add(1)
				pending := stopEarlySteps([]cleanupStep{
					{"joined", func() error { close(completed); return nil }},
					{"blocked", func() error { <-blocked; return nil }},
				}, 25*time.Millisecond)
				if len(pending) != 1 || pending[0] != "blocked" {
					t.Errorf("pending=%v", pending)
				}
			},
			late: func() { late.Add(1) },
		}
		c.StopEarly()
		<-completed
		if late.Load() != 0 {
			t.Fatal("late cleanup ran before HTTP drain")
		}
		close(blocked)
		c.Close()
		c.Close()
		if early.Load() != 1 || late.Load() != 1 {
			t.Fatalf("early=%d late=%d", early.Load(), late.Load())
		}
	})
}

func TestWholeLatePhaseIsBoundedAndClosesInfrastructure(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		blocked := make(chan struct{})
		defer close(blocked)
		var closed, diagnosed atomic.Int32
		started := time.Now()
		pending := stopLateGroups([][]cleanupStep{
			{{"TokenRefresh in-flight completion", func() error { <-blocked; return nil }}},
			{{"later sink", func() error { t.Error("later group started after deadline"); return nil }}},
		}, []cleanupStep{
			{"Redis", func() error { closed.Add(1); return nil }},
			{"Ent", func() error { closed.Add(1); return nil }},
		}, 50*time.Millisecond, 10*time.Millisecond, func() { diagnosed.Add(1) })
		if time.Since(started) > 200*time.Millisecond {
			t.Fatal("late cleanup did not respect its single bound")
		}
		if len(pending) != 2 || closed.Load() != 2 || diagnosed.Load() != 1 {
			t.Fatalf("pending=%v closed=%d diagnostic=%d", pending, closed.Load(), diagnosed.Load())
		}
		if earlyStopTimeout+parseShutdownGrace("")+lateStopTimeout != 30*time.Second {
			t.Fatal("default worst-case exit budget changed")
		}
	})
}
