package engagement

import (
	"context"
	"sort"
)

// Backtest: the forecasts made again as they would have been on past days whose outcome is known, with
// every model refitted to the days before each, and scored against what happened (rolling origin).
// Only customers who had used AG by then are forecast again: for the others there is no habit to test.
// The chances are compared with the plain base rate of the earlier weeks; customers' weeks overlap and
// resemble each other, so the skill's interval resamples whole customers. The amounts' intervals are
// checked against what was spent and paid, and widened by what they missed by (intervals.go).

const (
	// backtestCutoffs is how many days are gone back over; the last one's week has just closed.
	backtestCutoffs = 45
	backtestWeek    = 7
	backtestMonth   = 28
	skillResamples  = 1000
	// backtestCustomers is the most customers forecast again (the models still learn from everyone):
	// beyond it an even sample speaks for the rest, so the backtest takes seconds, not minutes.
	backtestCustomers = 200
)

// Score is one seven-day forecast's record.
type Score struct {
	Predictions int `json:"predictions"`
	Events      int `json:"events"`
	Customers   int `json:"customers"`
	// Brier is the mean squared error of the chance, BaseBrier the base rate's.
	Brier     float64 `json:"brier"`
	BaseBrier float64 `json:"base_brier"`
	// Skill is 1 − Brier ÷ BaseBrier: above 0 the model beats the base rate. SkillLow and SkillHigh
	// hold 90% of the resamples.
	Skill     float64 `json:"skill"`
	SkillLow  float64 `json:"skill_low"`
	SkillHigh float64 `json:"skill_high"`
	// AUC is the chance that a customer who did ranks above one who did not (0.5 is a coin).
	AUC float64 `json:"auc"`
	// Expected and Observed are the events forecast and seen.
	Expected float64 `json:"expected"`
	Observed float64 `json:"observed"`
}

// Backtest is the whole record.
type Backtest struct {
	Cutoffs  int   `json:"cutoffs"`
	Activity Score `json:"activity"`
	Topup    Score `json:"topup"`
	// Spend is a customer's spend; TotalSpend and TotalTopup the sums over customers.
	Spend      IntervalScore `json:"spend"`
	TotalSpend IntervalScore `json:"total_spend"`
	TotalTopup IntervalScore `json:"total_topup"`
}

// evenSample is at most n of the lines, evenly spaced.
func evenSample(lines []*timeline, n int) []*timeline {
	if len(lines) <= n {
		return lines
	}
	out := make([]*timeline, n)
	for i := range out {
		out[i] = lines[i*len(lines)/n]
	}
	return out
}

type outcome struct {
	user     int64
	p, base  float64
	happened bool
}

// runBacktest stops with the context's error when ctx ends.
func runBacktest(ctx context.Context, all []*timeline, live, today int64, cutoffs, perDraw int) (Backtest, error) {
	var out Backtest
	var lines []*timeline
	for _, t := range all {
		if t.started {
			lines = append(lines, t)
		}
	}
	within := func(from int64, happened func(int64) bool) bool {
		for d := from; d < from+backtestWeek; d++ {
			if happened(d) {
				return true
			}
		}
		return false
	}
	used := func(t *timeline, from int64) bool { return within(from, t.c.isActive) }
	paid := func(t *timeline, from int64) bool { return within(from, t.toppedUp) }
	// The base rate is the share of the earlier whole weeks, starting any day, that saw the event.
	weekly := func(cut, from int64, happened func(*timeline, int64) bool) float64 {
		n, k := 0.0, 0.0
		for _, t := range lines {
			for d := max(from, t.first+1, cut-trainingDays); d+backtestWeek <= cut; d++ {
				n++
				k += boolFloat(happened(t, d))
			}
		}
		return (k + 0.5) / (n + 1)
	}
	var activity, topup []outcome
	var spend, totalSpend, totalTopup []window
	sample := evenSample(lines, backtestCustomers)
	last := today - backtestWeek
	for cut := last - int64(cutoffs) + 1; cut <= last; cut++ {
		if err := ctx.Err(); err != nil {
			return Backtest{}, err
		}
		m := fitRegressions(lines, live, cut)
		if !m.Activity.Full && !m.Topup.Full {
			continue
		}
		out.Cutoffs++
		pools := poolsAt(lines, cut)
		draws := drawCoefficients(m, drawsBacktest, uint64(cut))
		useBase, payBase := weekly(cut, 0, used), weekly(cut, live, paid)
		var known []*timeline
		var spentBy, paidBy [][][]float64
		for _, t := range sample {
			if t.first >= cut {
				continue
			}
			f := simulate(t.input(cut, pools), m, draws, perDraw, backtestMonth, true)
			known, spentBy, paidBy = append(known, t), append(spentBy, f.paths.spentBy), append(paidBy, f.paths.paidBy)
			if m.Activity.Full {
				activity = append(activity, outcome{user: t.c.ID, p: f.PActive7, base: useBase, happened: used(t, cut)})
			}
			if m.Topup.Full {
				topup = append(topup, outcome{user: t.c.ID, p: f.PTopup7, base: payBase, happened: paid(t, cut)})
			}
		}
		if len(known) == 0 {
			continue
		}
		for days := int64(backtestWeek); days <= backtestMonth && cut+days <= today; days += backtestWeek {
			at := func(all [][][]float64) [][]float64 {
				one := make([][]float64, len(all))
				for i := range all {
					one[i] = all[i][days-1]
				}
				return one
			}
			spent, credited := 0.0, 0.0
			for i, t := range known {
				v := t.spentIn(cut, cut+days)
				spent += v
				credited += t.paidIn(cut, cut+days)
				if m.Activity.Full {
					spend = append(spend, windowOf(cut, days, v, interval(spentBy[i][days-1])))
				}
			}
			if m.Activity.Full {
				totalSpend = append(totalSpend, windowOf(cut, days, spent, interval(sumPaths(at(spentBy)))))
			}
			if m.Topup.Full {
				totalTopup = append(totalTopup, windowOf(cut, days, credited, interval(sumPaths(at(paidBy)))))
			}
		}
	}
	out.Activity, out.Topup = scoreOutcomes(activity), scoreOutcomes(topup)
	out.Spend, out.TotalSpend, out.TotalTopup = scoreIntervals(spend), scoreIntervals(totalSpend), scoreIntervals(totalTopup)
	return out, nil
}

func scoreOutcomes(all []outcome) Score {
	var s Score
	if len(all) == 0 {
		return s
	}
	type sums struct{ model, base float64 }
	byUser := map[int64]*sums{}
	var ids []int64
	var yes, no []float64
	for _, o := range all {
		u := byUser[o.user]
		if u == nil {
			u = &sums{}
			byUser[o.user] = u
			ids = append(ids, o.user)
		}
		y := boolFloat(o.happened)
		u.model += (o.p - y) * (o.p - y)
		u.base += (o.base - y) * (o.base - y)
		s.Expected += o.p
		s.Observed += y
		if o.happened {
			yes = append(yes, o.p)
		} else {
			no = append(no, o.p)
		}
	}
	model, base := 0.0, 0.0
	for _, id := range ids {
		model += byUser[id].model
		base += byUser[id].base
	}
	n := float64(len(all))
	s.Predictions, s.Events, s.Customers = len(all), len(yes), len(ids)
	s.Brier, s.BaseBrier = model/n, base/n
	if base > 0 {
		s.Skill = 1 - model/base
	}
	r := newRand(uint64(len(all)), 0x589965cc75374cc3)
	skills := make([]float64, 0, skillResamples)
	for i := 0; i < skillResamples; i++ {
		model, base := 0.0, 0.0
		for range ids {
			u := byUser[ids[r.IntN(len(ids))]]
			model += u.model
			base += u.base
		}
		if base > 0 {
			skills = append(skills, 1-model/base)
		}
	}
	sort.Float64s(skills)
	s.SkillLow, s.SkillHigh = quantile(skills, 0.05), quantile(skills, 0.95)
	s.AUC = auc(yes, no)
	return s
}

// auc is the Mann–Whitney statistic, ties counting a half.
func auc(yes, no []float64) float64 {
	if len(yes) == 0 || len(no) == 0 {
		return 0.5
	}
	sort.Float64s(no)
	sum := 0.0
	for _, v := range yes {
		below := sort.SearchFloat64s(no, v)
		upTo := sort.Search(len(no), func(i int) bool { return no[i] > v })
		sum += float64(below) + float64(upTo-below)/2
	}
	return sum / float64(len(yes)) / float64(len(no))
}
