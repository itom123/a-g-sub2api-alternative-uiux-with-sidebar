package engagement

import "math"

// 积极度: what state a customer is in, read off the forecast and off their own past, never off
// what they once built up. (Until December 2026 it came from the retired game's upkeep law, whose
// store of points lasts up to 120 days: every customer read as thriving, even one who never came.)
//
// Two questions decide it, each answered with a chance:
//
//  1. Will they use AG in the coming week, or at least the coming month? The activity model says.
//     Below a half the customer is quiet, or lapsed.
//  2. If they will: is their use this week different from their own four weeks before? The mean day
//     of both spans is drawn by the Bayesian bootstrap (Rubin 1981), which assumes nothing about how
//     uneven the days are. A change counts when it is three tenths or more and at least 80%
//     certain: in AG's own record such customers spent about half their earlier rate the week after
//     a fall, and three times it after a rise.
//
// The score is the share of the coming seven days they are expected to use AG on, 0 to 100.

const (
	ConditionRising     = "rising"
	ConditionSteady     = "steady"
	ConditionNew        = "new"
	ConditionCooling    = "cooling"
	ConditionQuiet      = "quiet"
	ConditionLapsed     = "lapsed"
	ConditionNotStarted = "not_started"

	recentSpanDays   = 7
	baselineSpanDays = 28
	// baselineLeastDays is the shortest own past worth comparing with; less is a new customer.
	baselineLeastDays = 7
	changeRatio       = 0.7
	changeCertainty   = 0.8
	changeDraws       = 2000
)

// Change compares a customer's last seven closed days with their own four weeks before.
type Change struct {
	// Ratio is the recent mean day over the earlier one (median of the draws).
	Ratio float64 `json:"ratio"`
	// PDown and PUp are the chances it fell below 0.7 or rose above 1/0.7.
	PDown float64 `json:"p_down"`
	PUp   float64 `json:"p_up"`
}

// isNew says the customer's own past is still too short to compare with.
func (t *timeline) isNew(today int64) bool {
	return t.started && today-recentSpanDays-t.first < baselineLeastDays
}

// change is nil while the customer is new, or without any spend in either span.
func (t *timeline) change(today int64) *Change {
	if !t.started || t.isNew(today) {
		return nil
	}
	from := max(t.first, today-recentSpanDays-baselineSpanDays)
	split := today - recentSpanDays
	span := func(a, b int64) []float64 {
		var out []float64
		for day := a; day < b; day++ {
			out = append(out, clean(t.c.days[day].USD))
		}
		return out
	}
	recent, before := span(split, today), span(from, split)
	if mean(recent)+mean(before) <= 0 {
		return nil
	}
	r := newRand(seedFor(t.c.ID, today, 'c'), 0xe7037ed1a0b428db)
	draw := func(values []float64) float64 {
		sum, total := 0.0, 0.0
		for _, v := range values {
			w := r.ExpFloat64()
			sum += w * v
			total += w
		}
		return sum / total
	}
	// A cent a day keeps two idle spans from reading as an endless change.
	const least = 0.01
	ratios := make([]float64, changeDraws)
	down, up := 0, 0
	for i := range ratios {
		q := (draw(recent) + least) / (draw(before) + least)
		ratios[i] = q
		if q < changeRatio {
			down++
		}
		if q > 1/changeRatio {
			up++
		}
	}
	return &Change{Ratio: median(ratios), PDown: float64(down) / changeDraws, PUp: float64(up) / changeDraws}
}

// condition reads the state off the forecast and the change. Someone back after a silence longer than
// both spans has nothing to be compared with, and reads as steady until they have.
func (t *timeline) condition(f Forecast, change *Change, today int64) string {
	switch {
	case !t.started:
		return ConditionNotStarted
	case f.PActive30 < 0.5:
		return ConditionLapsed
	case f.PActive7 < 0.5:
		return ConditionQuiet
	case t.isNew(today):
		return ConditionNew
	case change == nil:
		return ConditionSteady
	case change.PDown >= changeCertainty:
		return ConditionCooling
	case change.PUp >= changeCertainty:
		return ConditionRising
	default:
		return ConditionSteady
	}
}

func scoreOf(started bool, f Forecast) float64 {
	if !started {
		return 0
	}
	return clamp(100*f.ActiveDays7/7, 0, 100)
}

func mean(values []float64) float64 {
	if len(values) == 0 {
		return 0
	}
	s := 0.0
	for _, v := range values {
		s += v
	}
	return s / math.Max(1, float64(len(values)))
}
