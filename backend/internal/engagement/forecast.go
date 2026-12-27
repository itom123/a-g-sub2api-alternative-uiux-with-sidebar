package engagement

import (
	"math"
	"sort"
)

// Forecast: Monte Carlo over the next HorizonDays days, one 24-hour step at a time from now. Every
// path first draws what the data leave uncertain (the regressions' coefficients, how much each past
// amount counts), then lives day by day: the customer uses AG or not (activity.go: a first use, for one
// who has never used it, then the daily habit); on a day of use they top up or not (topup.go), as often
// as the path brings it, and spend an amount drawn from days like their own (sampler.go), of which the
// balance pays its usual share while it lasts. The paths' shares are the probabilities, their spread the
// intervals.

const (
	HorizonDays = 30
	// Every coefficient draw carries pathsPerDraw paths. The draws are the same for every customer,
	// so sums over customers keep what the customers' errors have in common.
	drawsLive     = 100
	drawsBacktest = 20
	pathsPerDraw  = 20
	// pathsPerDrawLarge is used above largeCohort customers.
	pathsPerDrawLarge = 10
	largeCohort       = 300
)

// forecastInput is one customer when the forecast is made.
type forecastInput struct {
	// waiting says they have never used AG, age how many days the account has been open.
	waiting      bool
	age          float64
	activity     activityState
	wallet       wallet
	spend, topup amounts
	// balanceShare is the share of spend the balance pays (the rest is on a subscription).
	balanceShare float64
	seed         uint64
}

// coefficients are shared draws from the regressions' posteriors.
type coefficients struct {
	activity, topup, start [][]float64
}

func drawCoefficients(m Models, n int, seed uint64) coefficients {
	r := newRand(seed, 0xa0761d6478bd642f)
	var c coefficients
	for i := 0; i < n; i++ {
		c.activity = append(c.activity, m.Activity.draw(r))
		c.topup = append(c.topup, m.Topup.draw(r))
	}
	for i := 0; i < n; i++ {
		c.start = append(c.start, m.Start.draw(r))
	}
	return c
}

// Forecast is what the simulation says about the next HorizonDays days.
type Forecast struct {
	// PActive7 and PActive30 are the chances of any use within 7 and 30 days; ActiveDays7 and
	// ActiveDays30 how many of them see use.
	PActive7     float64 `json:"p_active_7d"`
	PActive30    float64 `json:"p_active_30d"`
	ActiveDays7  float64 `json:"active_days_7d"`
	ActiveDays30 float64 `json:"active_days_30d"`
	// TopupCDF[k] is the chance of a top-up within k+1 days. PTopup7Low and High hold 80% of what
	// the coefficients leave open about the seven-day chance.
	TopupCDF    []float64 `json:"topup_cdf"`
	PTopup1     float64   `json:"p_topup_1d"`
	PTopup7     float64   `json:"p_topup_7d"`
	PTopup7Low  float64   `json:"p_topup_7d_low"`
	PTopup7High float64   `json:"p_topup_7d_high"`
	PTopup30    float64   `json:"p_topup_30d"`
	// NextTopupDays is the median wait for the next top-up, nil past the horizon.
	NextTopupDays *float64 `json:"next_topup_days"`
	// Topups7, Topups30 and TopupAmount30 count every top-up, not just the next.
	Topups7       float64  `json:"topups_7d"`
	Topups30      float64  `json:"topups_30d"`
	TopupAmount30 Interval `json:"topup_amount_30d"`
	// Spend7 and Spend30 are total spend; BalanceSpend30 what the balance pays of it.
	Spend7         Interval `json:"spend_7d"`
	Spend30        Interval `json:"spend_30d"`
	BalanceSpend30 Interval `json:"balance_spend_30d"`
	// SpendPath[k] is the total spend by the end of day k+1 (detail only).
	SpendPath []Interval `json:"spend_path,omitempty"`
	// PDeplete7 and PDeplete30 are the chances the balance runs out (with no top-up) within 7 and 30
	// days; DepletionDays the median time it takes, nil past the horizon.
	PDeplete7     float64  `json:"p_deplete_7d"`
	PDeplete30    float64  `json:"p_deplete_30d"`
	DepletionDays *float64 `json:"depletion_days"`

	// paths are this customer's totals path by path, for sums over customers.
	paths pathTotals
}

type pathTotals struct {
	spend, balance, topup []float64
	// spentBy and paidBy are the totals by the end of each day (detail only).
	spentBy, paidBy [][]float64
}

// simulate runs perDraw paths under every coefficient draw for `horizon` days. detail keeps the
// day-by-day spend.
func simulate(in forecastInput, m Models, c coefficients, perDraw, horizon int, detail bool) Forecast {
	r := newRand(in.seed, 0x9e3779b97f4a7c15)
	n := len(c.activity) * perDraw
	week := min(7, horizon)
	out := Forecast{TopupCDF: make([]float64, horizon)}
	spend7, spend30 := make([]float64, 0, n), make([]float64, 0, n)
	balance30, topup30 := make([]float64, 0, n), make([]float64, 0, n)
	weekly := weekChances{perDraw: perDraw}
	depleted := make([]float64, horizon+1)
	var spentBy, paidBy [][]float64
	if detail {
		spentBy, paidBy = make([][]float64, horizon), make([][]float64, horizon)
		for k := range spentBy {
			spentBy[k], paidBy[k] = make([]float64, 0, n), make([]float64, 0, n)
		}
	}
	xa, xw := make([]float64, len(ActivityFeatures)), make([]float64, len(TopupFeatures))
	for g := range c.activity {
		spendW, topupW := in.spend.posterior(r), in.topup.posterior(r)
		for p := 0; p < perDraw; p++ {
			use, w, started := in.activity, in.wallet, !in.waiting
			// bare is the balance had nobody topped up: it says when it runs out, and the chance of the
			// first top-up is read from it, so none of that rides on a coin toss.
			bare := in.wallet
			none, empty := 1.0, horizon
			spent, paid, credited := 0.0, 0.0, 0.0
			used7, used30 := 0, 0
			topped := false
			for k := 0; k < horizon; k++ {
				var active bool
				if started {
					use.put(xa)
					active = r.Float64() < m.Activity.probAt(c.activity[g], xa)
					use.step(active)
				} else {
					// The habit is followed from the day after the first use.
					active = r.Float64() < m.Start.probAt(c.start[g], startFeatures(in.age+float64(k)))
					started = active
				}
				day, due := 0.0, 0.0
				if active {
					bare.put(xw)
					h := m.Topup.probAt(c.topup[g], xw)
					none *= 1 - h
					if topped {
						w.put(xw)
						h = m.Topup.probAt(c.topup[g], xw)
					}
					if r.Float64() < h {
						v := in.topup.pick(r, topupW)
						w.balance += v
						w.topups++
						credited += v
						out.Topups30++
						if k < week {
							out.Topups7++
						}
						topped = true
					}
					w.exposure++
					bare.exposure++
					day = in.spend.pick(r, spendW)
					due = day * in.balanceShare
					// What the balance cannot pay is not used.
					if room := math.Max(0, w.balance); due > room {
						day -= due - room
						due = room
					}
					if k < week {
						used7++
					}
					used30++
				}
				out.TopupCDF[k] += 1 - none
				w.balance -= due
				w.spend(due)
				bareDue := math.Min(due, math.Max(0, bare.balance))
				bare.balance -= bareDue
				bare.spend(bareDue)
				if empty == horizon && bare.balance <= 1e-9 {
					empty = k
				}
				spent += day
				paid += due
				if detail {
					spentBy[k], paidBy[k] = append(spentBy[k], spent), append(paidBy[k], credited)
				}
				if k == week-1 {
					spend7 = append(spend7, spent)
					weekly.add(1 - none)
				}
			}
			out.ActiveDays7 += float64(used7)
			out.ActiveDays30 += float64(used30)
			out.PActive7 += boolFloat(used7 > 0)
			out.PActive30 += boolFloat(used30 > 0)
			spend30, balance30, topup30 = append(spend30, spent), append(balance30, paid), append(topup30, credited)
			depleted[empty]++
		}
		weekly.close()
	}
	total := float64(n)
	for _, v := range []*float64{&out.ActiveDays7, &out.ActiveDays30, &out.PActive7, &out.PActive30, &out.Topups7, &out.Topups30} {
		*v /= total
	}
	for k := range out.TopupCDF {
		out.TopupCDF[k] /= total
	}
	out.NextTopupDays = medianDay(out.TopupCDF)
	out.PTopup1, out.PTopup7, out.PTopup30 = out.TopupCDF[0], out.TopupCDF[week-1], out.TopupCDF[horizon-1]
	out.PTopup7Low, out.PTopup7High = weekly.interval()
	out.paths = pathTotals{spend: spend30, balance: balance30, topup: topup30, spentBy: spentBy, paidBy: paidBy}
	margin := m.Backtest.Spend.Margin
	atWeek, atEnd := margin.ahead(week), margin.ahead(horizon)
	out.Spend7, out.Spend30, out.BalanceSpend30 = interval(spend7).widened(atWeek), interval(spend30).widened(atEnd), interval(balance30).widened(atEnd)
	out.TopupAmount30 = interval(topup30)
	run := make([]float64, horizon)
	sum := 0.0
	for k := range run {
		sum += depleted[k] / total
		run[k] = sum
	}
	out.PDeplete7, out.PDeplete30, out.DepletionDays = run[week-1], run[horizon-1], medianDay(run)
	if detail {
		out.SpendPath = make([]Interval, horizon)
		for k := range spentBy {
			out.SpendPath[k] = interval(spentBy[k]).widened(margin.ahead(k + 1))
		}
	}
	return out
}

// weekChances are the seven-day chances under each coefficient draw. Each is a mean over perDraw paths,
// which adds noise of its own; interval takes that out, so what is left is what the coefficients leave
// open.
type weekChances struct {
	perDraw      int
	sum, squares float64   // of the open draw's paths
	means        []float64 // of the closed draws
	variances    float64   // of those means, from their paths
}

func (w *weekChances) add(p float64) {
	w.sum += p
	w.squares += p * p
}

func (w *weekChances) close() {
	n := float64(w.perDraw)
	m := w.sum / n
	w.means = append(w.means, m)
	if w.perDraw > 1 {
		w.variances += math.Max(0, w.squares-n*m*m) / (n - 1) / n
	}
	w.sum, w.squares = 0, 0
}

// interval holds 80% of the draws, each pulled towards their mean by the noise's part of the variance.
func (w *weekChances) interval() (low, high float64) {
	if len(w.means) == 0 {
		return 0, 0
	}
	centre, spread := mean(w.means), 0.0
	for _, m := range w.means {
		spread += (m - centre) * (m - centre) / math.Max(1, float64(len(w.means)-1))
	}
	keep := 0.0
	if noise := w.variances / float64(len(w.means)); spread > noise {
		keep = math.Sqrt(1 - noise/spread)
	}
	s := append([]float64(nil), w.means...)
	sort.Float64s(s)
	return centre + keep*(quantile(s, 0.1)-centre), centre + keep*(quantile(s, 0.9)-centre)
}

// medianDay is when a cumulative chance by the end of each day passes a half, read within the day.
func medianDay(cdf []float64) *float64 {
	before := 0.0
	for k, p := range cdf {
		if p >= 0.5 {
			v := float64(k) + clamp((0.5-before)/math.Max(1e-9, p-before), 0, 1)
			return &v
		}
		before = p
	}
	return nil
}

// sumPaths adds customers' totals path by path.
func sumPaths(all [][]float64) []float64 {
	var out []float64
	for _, values := range all {
		if out == nil {
			out = make([]float64, len(values))
		}
		for i, v := range values {
			out[i] += v
		}
	}
	return out
}
