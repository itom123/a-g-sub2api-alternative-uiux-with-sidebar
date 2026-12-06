package town

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestNextTickGatesStartsAndRests(t *testing.T) {
	at := time.Date(2026, 12, 6, 6, 0, 0, 0, time.UTC)
	every, budget := time.Minute, 45*time.Second
	// A short tick: the next starts a minute after this one started.
	require.Equal(t, at.Add(time.Minute), nextTick(at, at.Add(10*time.Second), every, budget))
	// A tick that used its budget and one call more: still at least 15 s of rest after it.
	require.Equal(t, at.Add(55*time.Second+15*time.Second), nextTick(at, at.Add(55*time.Second), every, budget))
	// Cut at the hard bound (75 s): 15 s of rest, so 75 s of work in 90 s at worst.
	require.Equal(t, at.Add(90*time.Second), nextTick(at, at.Add(75*time.Second), every, budget))
}

// scheduled runs the loop with a tick that records when it starts and works for `work`.
type scheduled struct {
	mu     sync.Mutex
	starts []time.Time
}

func (r *scheduled) times() []time.Time {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]time.Time(nil), r.starts...)
}

func startLoop(t *testing.T, every, budget, work time.Duration) (*Service, *scheduled) {
	t.Helper()
	s := NewService(nil, Config{Secret: []byte("test"), TickEvery: every, TickBudget: budget, RegionEvery: time.Hour})
	r := &scheduled{}
	s.tick = func(ctx context.Context) error {
		r.mu.Lock()
		r.starts = append(r.starts, time.Now())
		r.mu.Unlock()
		select {
		case <-time.After(work):
		case <-ctx.Done():
		}
		return nil
	}
	root, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	go s.loop(root)
	t.Cleanup(s.Stop)
	return s, r
}

// Customers opening their towns, ticks running out of budget and the minute's timer all ask for
// ticks; however many ask, a new tick starts at most once per interval.
func TestLoopCoalescesKicksIntoOneTickPerInterval(t *testing.T) {
	every := 200 * time.Millisecond
	s, r := startLoop(t, every, 150*time.Millisecond, 20*time.Millisecond)
	end := time.Now().Add(1100 * time.Millisecond)
	for time.Now().Before(end) {
		s.Kick()
		time.Sleep(5 * time.Millisecond)
	}
	starts := r.times()
	require.LessOrEqual(t, len(starts), 7, "about one tick per interval, not one per kick")
	require.GreaterOrEqual(t, len(starts), 4, "owed ticks still run")
	for i := 1; i < len(starts); i++ {
		require.GreaterOrEqual(t, starts[i].Sub(starts[i-1]), every*9/10, "tick %d started too soon after the last", i)
	}
}

// A long tick (past its budget) is followed by rest before the next.
func TestLoopRestsAfterALongTick(t *testing.T) {
	every, budget := 200*time.Millisecond, 150*time.Millisecond
	s, r := startLoop(t, every, budget, 300*time.Millisecond)
	end := time.Now().Add(900 * time.Millisecond)
	for time.Now().Before(end) {
		s.Kick()
		time.Sleep(10 * time.Millisecond)
	}
	starts := r.times()
	require.GreaterOrEqual(t, len(starts), 2)
	for i := 1; i < len(starts); i++ {
		// Each tick works 300 ms, then at least every - budget (50 ms) of rest.
		require.GreaterOrEqual(t, starts[i].Sub(starts[i-1]), 300*time.Millisecond+(every-budget)*9/10)
	}
}

// The first tick runs as the loop starts; a kick while the gate is shut waits for it (the next
// tick starts when the gate opens, not sooner); and stopping is quick while the gate is waiting.
func TestLoopWaitsForTheGateAndStopsQuickly(t *testing.T) {
	every := 300 * time.Millisecond
	s, r := startLoop(t, every, 200*time.Millisecond, 5*time.Millisecond)
	require.Eventually(t, func() bool { return len(r.times()) >= 1 }, 200*time.Millisecond, 5*time.Millisecond, "the first tick runs at start")
	first := r.times()[0]
	s.Kick()
	require.Eventually(t, func() bool { return len(r.times()) >= 2 }, 2*every, 5*time.Millisecond, "an owed tick runs when the gate opens")
	second := r.times()[1]
	require.GreaterOrEqual(t, second.Sub(first), every*9/10, "not before the gate opens")
	require.Less(t, second.Sub(first), every+150*time.Millisecond, "and not long after")
	s.Kick() // the gate is shut again: this one waits
	stopped := make(chan struct{})
	go func() { s.Stop(); close(stopped) }()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Stop waited on the gate")
	}
}
