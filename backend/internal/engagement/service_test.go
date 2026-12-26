package engagement

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// The backtest is the slow part: it runs in the background, on a new day or when asked, and no
// administrator's request waits for it.
func TestTheBacktestRunsApartFromTheRefresh(t *testing.T) {
	now := testNow
	s := NewService(nil)
	s.disabled, s.now = false, func() time.Time { return now }
	require.False(t, s.backtestDue(true, time.Time{}), "nothing to go back over yet")

	lines, m := fitted(t, payers(5, 12, 40))
	today := DayNumber(testNow)
	s.snapshot = &snapshot{lines: lines, models: m, today: today, perDraw: 2, overview: Overview{ComputedAt: now, Paths: 7}}
	require.True(t, s.backtestDue(false, time.Time{}))
	require.False(t, s.backtestDue(false, now.Add(-time.Minute)), "one that just failed waits")
	require.True(t, s.backtestDue(false, now.Add(-backtestRetry)))

	stopped, cancel := context.WithCancel(context.Background())
	cancel()
	s.backtest(stopped)
	require.Nil(t, s.record, "an unfinished backtest leaves no record")
	s.backtest(context.Background())
	require.NotNil(t, s.record)
	require.Equal(t, today, s.record.today)
	require.Positive(t, s.record.backtest.Activity.Predictions)
	require.False(t, s.backtestDue(false, time.Time{}), "once a day is enough")
	require.True(t, s.backtestDue(true, now), "unless asked for")
	s.snapshot.today++
	require.True(t, s.backtestDue(false, time.Time{}))

	for range 2 {
		o, err := s.Refresh(context.Background(), true)
		require.NoError(t, err)
		require.Equal(t, 7, o.Paths, "a refresh a moment ago is answered with")
	}
	require.Len(t, s.asked, 1, "asking twice asks once")
}

func TestStopEndsTheWorkInHand(t *testing.T) {
	s := NewService(nil)
	began, ended := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(ended)
		s.pass(time.Hour, func(ctx context.Context) {
			close(began)
			<-ctx.Done()
		})
	}()
	<-began
	close(s.stop)
	<-ended
	s.pass(time.Hour, func(context.Context) { t.Error("nothing starts after Stop") })
	s.stop = make(chan struct{})
	require.NotPanics(t, func() { s.pass(time.Hour, func(context.Context) { panic("a fault") }) })
}
