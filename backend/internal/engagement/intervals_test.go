package engagement

import (
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

// Forecasts whose ends are too close by half are moved out until eight in ten hold, one to four
// weeks ahead alike, and the check never uses what was not yet known.
func TestMarginsMakeTheIntervalsHold(t *testing.T) {
	r := newRand(12, 1)
	var windows []window
	for cut := int64(0); cut < 60; cut++ {
		for c := 0; c < 25; c++ {
			level := 3 + r.NormFloat64()
			for days := int64(7); days <= 28 && cut+days <= 66; days += 7 {
				spread := math.Sqrt(float64(days) / 28)
				windows = append(windows, window{cut: cut, days: days, lo: level - 0.64*spread, hi: level + 0.64*spread, was: level + spread*r.NormFloat64()})
			}
		}
	}
	s := scoreIntervals(windows)
	require.InDelta(t, 0.48, s.Raw, 0.05, "half the normal's ten-to-ninety range holds under half")
	require.InDelta(t, 1.28-0.64, s.Margin.Low, 0.12)
	require.InDelta(t, 1.28-0.64, s.Margin.High, 0.12)
	require.NotNil(t, s.Checked)
	require.InDelta(t, 0.8, *s.Checked, 0.05)

	late := append([]window(nil), windows...)
	for i := range late {
		if late[i].cut >= 50 {
			late[i].was = 50 // whatever happened at the end changes nothing learned before it
		}
	}
	early := func(all []window) (out []window) {
		for _, w := range all {
			if w.cut+w.days <= 50 {
				out = append(out, w)
			}
		}
		return out
	}
	require.Equal(t, marginOf(early(windows)), marginOf(early(late)))
	require.Nil(t, scoreIntervals(windows[:3]).Checked, "too little to check with")
	require.Zero(t, scoreIntervals(nil))
}

func TestRecentMissesCountMore(t *testing.T) {
	var windows []window
	for cut := int64(0); cut < 60; cut++ {
		was := 4.0 // far above, in the past
		if cut >= 30 {
			was = 2.0
		}
		windows = append(windows, window{cut: cut, days: 28, lo: 1, hi: 2, was: was})
	}
	require.InDelta(t, 2, marginOf(windows).High, 1e-9, "a month on, the old misses still hold a tenth of the weight")
	for cut := int64(60); cut < 85; cut++ {
		windows = append(windows, window{cut: cut, days: 28, lo: 1, hi: 2, was: 2})
	}
	require.Zero(t, marginOf(windows).High, "another month on, they do not")
}

func TestWideningMovesTheEndsOnly(t *testing.T) {
	iv := Interval{Mean: 12, P10: 5, P50: 10, P90: 20}
	wide := iv.widened(Margin{Low: 0.5, High: math.Log(2)})
	require.Equal(t, iv.Mean, wide.Mean)
	require.Equal(t, iv.P50, wide.P50)
	require.InDelta(t, 6*math.Exp(-0.5)-1, wide.P10, 1e-9)
	require.InDelta(t, 41, wide.P90, 1e-9)
	require.InDelta(t, 0, iv.widened(Margin{Low: 9}).P10, 0)
	require.Equal(t, Margin{Low: 0.5, High: 1}, Margin{Low: 1, High: 2}.ahead(7))
	same := iv.widened(Margin{})
	require.InDelta(t, iv.P10, same.P10, 1e-9)
	require.InDelta(t, iv.P90, same.P90, 1e-9)
}
