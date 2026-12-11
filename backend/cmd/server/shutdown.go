package main

import (
	"context"
	"errors"
	"log"
	"net"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	earlyStopTimeout  = 10 * time.Second
	lateStopTimeout   = 15 * time.Second
	lateInfraReserve  = 2 * time.Second
	bindRetryTimeout  = 15 * time.Second
	bindRetryInterval = 100 * time.Millisecond
)

func parseShutdownGrace(raw string) time.Duration {
	seconds, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil {
		seconds = 5
	}
	if seconds < 5 {
		seconds = 5
	}
	if seconds > 600 {
		seconds = 600
	}
	return time.Duration(seconds) * time.Second
}

// Bind before constructing the providers: their background jobs must not start
// until the predecessor has finished its early-stop phase and released the port.
func listenWithRetry(ctx context.Context, address string) (net.Listener, error) {
	return retryListen(ctx, address, net.Listen, bindRetryInterval)
}

func retryListen(ctx context.Context, address string, listen func(string, string) (net.Listener, error), interval time.Duration) (net.Listener, error) {
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		listener, err := listen("tcp", address)
		if err == nil {
			return listener, nil
		}
		addressInUse := errors.Is(err, syscall.EADDRINUSE) || runtime.GOOS == "windows" && errors.Is(err, syscall.Errno(10048))
		if !addressInUse {
			return nil, err
		}
		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return nil, ctx.Err()
		case <-timer.C:
		}
	}
}

type cleanupStep struct {
	name string
	fn   func() error
}

type applicationCleanup struct {
	earlyOnce sync.Once
	lateOnce  sync.Once
	early     func()
	late      func()
}

func (c *applicationCleanup) StopEarly() {
	if c != nil {
		c.earlyOnce.Do(c.early)
	}
}

func (c *applicationCleanup) Close() {
	if c != nil {
		c.StopEarly()
		c.lateOnce.Do(c.late)
	}
}

// Existing callbacks own cancellation and joining. The shared bound prevents a
// stuck background stop from holding the listener indefinitely; it cannot kill
// a Go goroutine. Report every callback still outstanding at that boundary.
func stopEarlySteps(steps []cleanupStep, timeout time.Duration) []string {
	return stopSteps("early", steps, timeout)
}

func stopSteps(phase string, steps []cleanupStep, timeout time.Duration) []string {
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	done := make(chan string, len(steps))
	pending := make(map[string]bool, len(steps))
	for _, step := range steps {
		pending[step.name] = true
		go func(step cleanupStep) {
			if err := step.fn(); err != nil {
				log.Printf("[Cleanup] %s %s failed: %v", phase, step.name, err)
			}
			done <- step.name
		}(step)
	}
	for len(pending) > 0 {
		select {
		case name := <-done:
			delete(pending, name)
		case <-timer.C:
			var unfinished []string
			for _, step := range steps {
				if pending[step.name] {
					unfinished = append(unfinished, step.name)
					log.Printf("[Cleanup] %s %s still stopping after %s; overlap risk", phase, step.name, timeout)
				}
			}
			return unfinished
		}
	}
	return nil
}

// Reserve part of the single late budget for closing both infrastructure clients.
// On expiry outstanding callbacks may still run; log them, close resources and
// return so process exit is never held indefinitely by a service Stop.
func stopLateGroups(groups [][]cleanupStep, infra []cleanupStep, timeout, reserve time.Duration, diagnose func()) []string {
	deadline := time.Now().Add(timeout)
	ctx, cancel := context.WithDeadline(context.Background(), deadline.Add(-reserve))
	defer cancel()
	pending := make(map[string]bool)
	var mu sync.Mutex
	for _, group := range groups {
		for _, step := range group {
			pending[step.name] = true
		}
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		for _, group := range groups {
			if ctx.Err() != nil {
				return
			}
			var wg sync.WaitGroup
			for _, step := range group {
				wg.Add(1)
				go func(step cleanupStep) {
					defer wg.Done()
					if err := step.fn(); err != nil {
						log.Printf("[Cleanup] late %s failed: %v", step.name, err)
					}
					mu.Lock()
					delete(pending, step.name)
					mu.Unlock()
				}(step)
			}
			wg.Wait()
		}
	}()
	select {
	case <-done:
	case <-ctx.Done():
	}
	cancel()
	mu.Lock()
	var unfinished []string
	for _, group := range groups {
		for _, step := range group {
			if pending[step.name] {
				unfinished = append(unfinished, step.name)
				log.Printf("[Cleanup] late %s unfinished at service deadline", step.name)
			}
		}
	}
	mu.Unlock()
	if len(unfinished) > 0 && diagnose != nil {
		diagnose()
	}
	unfinished = append(unfinished, stopSteps("infrastructure", infra, max(0, time.Until(deadline)))...)
	return unfinished
}
