package engagement

import (
	"math"
	"sort"
)

// Forecast: Monte Carlo over the next HorizonDays days, one 24-hour step at a time from now. Each
// path draws what is still uncertain about the customer from their posteriors (alive or not, the
// daily activity p, the churn θ, the spend rate ν), then lives day by day: an alive customer may
// stop for good (θ), uses AG with probability p, and a paid day spends Gamma(p_s, ν); the balance
// pays its usual share. Until the path's first top-up, the hazard model gives each day's chance of
// one from the path's own state (balance and runway, time since the last top-up against the
// customer's rhythm, idleness), and the top-up adds the customer's typical amount. Only the first
// top-up is simulated: what a top-up does to the odds of the next is not well enough known to
// chain them. The paths' shares give the probabilities; their spread gives the intervals.

const (
	HorizonDays = 30
	// Paths per customer: the probabilities' Monte Carlo error is at most about one point.
	pathsSmall = 4000
	pathsLarge = 1500
)

// forecastInput is one customer, now.
type forecastInput struct {
	activity ActivityPosterior
	spend    SpendPosterior
	// balanceShare is the share of spend the balance pays (the rest is on a subscription).
	balanceShare float64
	state        dayState
	// amount is the customer's typical top-up.
	amount float64
	seed   uint64
}

// Interval is a forecast's mean and its 10th, 50th and 90th percentiles.
type Interval struct {
	Mean float64 `json:"mean"`
	P10  float64 `json:"p10"`
	P50  float64 `json:"p50"`
	P90  float64 `json:"p90"`
}

// Forecast is what the simulation says about the next HorizonDays days.
type Forecast struct {
	// TopupCDF[k] is the chance of a top-up within k+1 days.
	TopupCDF []float64 `json:"topup_cdf"`
	PTopup1  float64   `json:"p_topup_1d"`
	PTopup7  float64   `json:"p_topup_7d"`
	PTopup30 float64   `json:"p_topup_30d"`
	// NextTopupDays is the median wait for the next top-up, nil past the horizon.
	NextTopupDays *float64 `json:"next_topup_days"`
	// ExpectedTopupAmount is the next top-up's expected amount within the horizon (chance × typical amount).
	ExpectedTopupAmount float64 `json:"expected_topup_amount_30d"`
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
	ActiveDays30  float64  `json:"active_days_30d"`
}

// simulate runs the paths. detail keeps the day-by-day spend path.
func simulate(in forecastInput, model HazardModel, paths int, detail bool) Forecast {
	r := newRand(in.seed, 0x9e3779b97f4a7c15)
	h := HorizonDays
	firstTopup := make([]int, h+1) // paths whose first top-up came on day k (index h: none)
	depleted := make([]int, h+1)
	spend7 := make([]float64, paths)
	spend30 := make([]float64, paths)
	balance30 := make([]float64, paths)
	var byDay [][]float64
	if detail {
		byDay = make([][]float64, h)
		for k := range byDay {
			byDay[k] = make([]float64, paths)
		}
	}
	activeDays := 0
	start := in.state.Balance
	for path := 0; path < paths; path++ {
		alive := r.Float64() < in.activity.PAlive
		p := betaDraw(r, in.activity.PA, in.activity.PB)
		theta := betaDraw(r, in.activity.TA, in.activity.TB)
		nu := gammaDraw(r, in.spend.Shape) / math.Max(in.spend.Rate, 1e-12)
		state := in.state
		first, empty := h, h
		cumulative, balanceSpent := 0.0, 0.0
		for k := 0; k < h; k++ {
			if k > 0 && alive && r.Float64() < theta {
				alive = false
			}
			if first == h && r.Float64() < model.Prob(state) {
				first = k
				state.Balance += in.amount
			}
			active := alive && r.Float64() < p
			spent := 0.0
			if active {
				activeDays++
				if r.Float64() >= in.spend.ZeroShare && nu > 0 {
					spent = gammaDraw(r, in.spend.P) / nu
				}
				state.Idle, state.NeverActive = 0, false
			} else {
				state.Idle++
			}
			paid := spent * in.balanceShare
			state.Balance -= paid
			state.SinceTopup++
			state.Open++
			cumulative += spent
			balanceSpent += paid
			if empty == h && (start <= 0 || balanceSpent >= start) {
				empty = k
			}
			if detail {
				byDay[k][path] = cumulative
			}
			if k == 6 {
				spend7[path] = cumulative
			}
		}
		spend30[path] = cumulative
		balance30[path] = balanceSpent
		firstTopup[first]++
		depleted[empty]++
	}
	n := float64(paths)
	out := Forecast{TopupCDF: make([]float64, h)}
	running := 0
	for k := 0; k < h; k++ {
		before := running
		running += firstTopup[k]
		out.TopupCDF[k] = float64(running) / n
		if out.NextTopupDays == nil && float64(running) >= n/2 {
			// Interpolated within the day the median falls in.
			frac := (n/2 - float64(before)) / math.Max(1, float64(firstTopup[k]))
			v := float64(k) + clamp(frac, 0, 1)
			out.NextTopupDays = &v
		}
	}
	out.PTopup1, out.PTopup7, out.PTopup30 = out.TopupCDF[0], out.TopupCDF[6], out.TopupCDF[h-1]
	out.ExpectedTopupAmount = out.PTopup30 * in.amount
	out.Spend7, out.Spend30, out.BalanceSpend30 = interval(spend7), interval(spend30), interval(balance30)
	running = 0
	for k := 0; k < h; k++ {
		before := running
		running += depleted[k]
		if k == 6 {
			out.PDeplete7 = float64(running) / n
		}
		if out.DepletionDays == nil && float64(running) >= n/2 {
			frac := (n/2 - float64(before)) / math.Max(1, float64(depleted[k]))
			v := float64(k) + clamp(frac, 0, 1)
			out.DepletionDays = &v
		}
	}
	out.PDeplete30 = float64(running) / n
	out.ActiveDays30 = float64(activeDays) / n
	if detail {
		out.SpendPath = make([]Interval, h)
		for k := range byDay {
			out.SpendPath[k] = interval(byDay[k])
		}
	}
	return out
}

func interval(values []float64) Interval {
	if len(values) == 0 {
		return Interval{}
	}
	s := append([]float64(nil), values...)
	sort.Float64s(s)
	sum := 0.0
	for _, v := range s {
		sum += v
	}
	return Interval{Mean: sum / float64(len(s)), P10: quantile(s, 0.1), P50: quantile(s, 0.5), P90: quantile(s, 0.9)}
}
