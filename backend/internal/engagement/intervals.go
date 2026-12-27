package engagement

import (
	"math"
	"sort"
)

// Intervals that hold what they say. The simulation's own 80% intervals come out too narrow: it
// expects the coming weeks to look like the last ones, and customers grow, or stop. So the backtest
// measures how far past them the truth fell, and every interval is moved out by that much: conformalised
// quantiles (Romano, Patterson and Candès 2019), each end on its own, on the log scale amounts live on.
//
// A miss grows with the square root of the days ahead, as a drifting level does, so misses after one,
// two, three and four weeks are read together; that lets last week's forecasts speak for the coming
// month long before a month has passed. AG changes from month to month, so a forecast counts half as
// much for every two weeks it is older (Barber, Candès, Ramdas and Tibshirani 2023): the intervals
// narrow by themselves as use settles, and widen when it does not.

const (
	marginHalfLifeDays = 14.0
	// marginMost bounds the four-week margin on the log scale (about twelvefold).
	marginMost = 2.5
	// marginLeastDays is the fewest earlier forecast days a margin is checked from.
	marginLeastDays = 5
	// slack is how close to an end still counts as inside, on the log scale.
	slack = 0.02
)

// Interval is a forecast's mean and its 10th, 50th and 90th percentiles.
type Interval struct {
	Mean float64 `json:"mean"`
	P10  float64 `json:"p10"`
	P50  float64 `json:"p50"`
	P90  float64 `json:"p90"`
}

func interval(values []float64) Interval {
	if len(values) == 0 {
		return Interval{}
	}
	s := append([]float64(nil), values...)
	sort.Float64s(s)
	return Interval{Mean: mean(s), P10: quantile(s, 0.1), P50: quantile(s, 0.5), P90: quantile(s, 0.9)}
}

// Margin is how far to move an interval's ends out four weeks ahead, on the log scale.
type Margin struct {
	Low  float64 `json:"low"`
	High float64 `json:"high"`
}

// ahead is the margin `days` ahead.
func (m Margin) ahead(days int) Margin {
	s := math.Sqrt(float64(days) / backtestMonth)
	return Margin{Low: m.Low * s, High: m.High * s}
}

func (iv Interval) widened(by Margin) Interval {
	iv.P10 = math.Max(0, math.Expm1(math.Log1p(iv.P10)-by.Low))
	iv.P90 = math.Expm1(math.Log1p(iv.P90) + by.High)
	return iv
}

// IntervalScore is the record of an 80% interval, one to four weeks ahead.
type IntervalScore struct {
	Windows int `json:"windows"`
	// Raw is how often the truth fell inside the simulation's own interval; Checked how often inside
	// the widened one, each margin learned only from what was known by then (nil with too little).
	Raw     float64  `json:"raw"`
	Checked *float64 `json:"checked"`
	// Margin is what the intervals are widened by now.
	Margin Margin `json:"margin"`
}

// window is one past forecast interval, `days` long from `cut`, and what happened, on the log scale.
type window struct {
	cut, days   int64
	lo, hi, was float64
}

func windowOf(cut, days int64, was float64, iv Interval) window {
	return window{cut: cut, days: days, was: math.Log1p(math.Max(0, was)), lo: math.Log1p(iv.P10), hi: math.Log1p(iv.P90)}
}

func (w window) inside(m Margin) bool {
	by := m.ahead(int(w.days))
	return w.was >= w.lo-by.Low-slack && w.was <= w.hi+by.High+slack
}

// marginOf is the margin that would have held 80% of the windows, a tenth missing on either side.
// Every day forecast from counts by its age, however many of its weeks have closed.
func marginOf(windows []window) Margin {
	if len(windows) == 0 {
		return Margin{}
	}
	latest, longest := windows[0].cut, map[int64]int64{}
	for _, w := range windows {
		latest = max(latest, w.cut)
		longest[w.cut] = max(longest[w.cut], w.days)
	}
	var below, above amounts
	for _, w := range windows {
		weight := recencyWeight(latest-w.cut, marginHalfLifeDays) * backtestWeek / float64(longest[w.cut])
		scale := math.Sqrt(backtestMonth / float64(w.days))
		below.add((w.lo-w.was)*scale, weight)
		above.add((w.was-w.hi)*scale, weight)
	}
	return Margin{Low: clamp(below.quantile(0.9), 0, marginMost), High: clamp(above.quantile(0.9), 0, marginMost)}
}

func scoreIntervals(windows []window) IntervalScore {
	s := IntervalScore{Windows: len(windows), Margin: marginOf(windows)}
	if len(windows) == 0 {
		return s
	}
	raw := 0.0
	byCut := map[int64][]window{}
	for _, w := range windows {
		raw += boolFloat(w.inside(Margin{}))
		byCut[w.cut] = append(byCut[w.cut], w)
	}
	s.Raw = raw / float64(len(windows))
	checked, held := 0.0, 0.0
	for cut, forecasts := range byCut {
		var known []window
		days := map[int64]bool{}
		for _, w := range windows {
			if w.cut+w.days <= cut {
				known = append(known, w)
				days[w.cut] = true
			}
		}
		if len(days) < marginLeastDays {
			continue
		}
		by := marginOf(known)
		for _, w := range forecasts {
			checked++
			held += boolFloat(w.inside(by))
		}
	}
	if checked > 0 {
		share := held / checked
		s.Checked = &share
	}
	return s
}
