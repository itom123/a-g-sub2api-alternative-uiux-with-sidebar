package engagement

import (
	"math"
	"sort"
)

// Top-ups: a discrete-time hazard model. Each customer-day is one trial: did the customer top up
// that day? Its chance is logistic in what was known at the start of the day:
//
//   - topped_up, frequency: whether they topped up before, and how often per day since their account
//     opened (log of (top-up days + ½)/(days open + 7), so a new account is not "frequent" by luck);
//   - overdue: how long since the last top-up (or since the account opened) against the customer's
//     own rhythm, log((since + 1)/(typical gap + 1)): some customers top up a little every day, others
//     once a month, so a fixed number of days means different things;
//   - runway: the balance in days of their recent balance spend (log days, capped at a year): a
//     prepaid customer tops up when the balance runs low (the old town's granary running out);
//   - idle, never_active: days since they last used AG (log), and whether they never have (new
//     customers top up before their first request, dormant ones not at all);
//   - vitality: the kept momentum law's share of earned scale still sustained.
//
// The coefficients are fitted to every live customer's last hazardWindowDays (the reach of
// usage_logs, which say what the balance paid) by ridge-penalised logistic regression (IRLS) on
// standardised features, so a small population cannot drive them to extremes.

const (
	hazardWindowDays = 90
	// hazardLambda is the ridge penalty on each standardised coefficient (not the intercept).
	hazardLambda = 2.0
	// hazardMinEvents is the fewest top-up days the full model needs; fewer fit the base rate only.
	hazardMinEvents  = 8
	burnHalfLifeDays = 7.0
	burnWindowDays   = 28
	maxRunwayDays    = 365.0
	// minBurn is the least daily balance spend runway divides by (balance units).
	minBurn = 0.01
	// gapPriorWeight is how many top-up gaps the population's typical gap is worth to one customer.
	gapPriorWeight = 2.0
)

// HazardFeatures name the model's inputs, in order.
var HazardFeatures = []string{"topped_up", "overdue", "frequency", "runway", "idle", "never_active", "vitality"}

// dayState is what is known about a customer at the start of a day (or now).
type dayState struct {
	ToppedUp bool
	// SinceTopup is days since the last top-up, or since the account opened if there was none.
	SinceTopup float64
	// TypicalGap is the customer's usual days between top-ups, pulled towards the population's.
	TypicalGap float64
	Topups     int // days with a top-up before
	// Open is days since the account opened.
	Open    float64
	Balance float64 // balance at the start (reconstructed for past days)
	Burn    float64 // recent daily balance spend
	// Idle is days since the last active day, or since the account opened if never active.
	Idle        float64
	NeverActive bool
	Vitality    float64 // the momentum law's vitality at the previous close
}

// RunwayDays is the balance in days of recent balance spend, capped at a year.
func (s dayState) RunwayDays() float64 {
	return math.Min(maxRunwayDays, math.Max(0, s.Balance)/math.Max(s.Burn, minBurn))
}

// Frequency is top-up days per day the account has been open, shrunk for young accounts.
func (s dayState) Frequency() float64 {
	return (float64(s.Topups) + 0.5) / (math.Max(0, s.Open) + 7)
}

// Overdue is the log of the time since the last top-up over the customer's typical gap (plus a day).
func (s dayState) Overdue() float64 {
	return math.Log1p(math.Max(0, s.SinceTopup)) - math.Log1p(math.Max(0, s.TypicalGap))
}

func (s dayState) features() []float64 {
	return []float64{boolFloat(s.ToppedUp), s.Overdue(), math.Log(s.Frequency()), math.Log1p(s.RunwayDays()),
		math.Log1p(math.Max(0, s.Idle)), boolFloat(s.NeverActive), clamp(s.Vitality, 0, 1)}
}

// raw are the inputs in their own units, for the drivers.
func (s dayState) raw() []float64 {
	return []float64{boolFloat(s.ToppedUp), s.SinceTopup, s.Frequency(), s.RunwayDays(), s.Idle, boolFloat(s.NeverActive), clamp(s.Vitality, 0, 1)}
}

// after is the state k days later if nothing but time and the usual spend happens.
func (s dayState) after(k float64) dayState {
	out := s
	out.SinceTopup += k
	out.Open += k
	out.Balance -= k * s.Burn
	return out
}

// hazardRow is one customer-day.
type hazardRow struct {
	user  int64
	day   int64
	state dayState
	topup bool
}

// HazardModel is a fitted top-up hazard.
type HazardModel struct {
	Features []string  `json:"features"`
	Coef     []float64 `json:"coefficients"` // intercept first, then one per feature (standardised)
	Mean     []float64 `json:"mean"`
	Scale    []float64 `json:"scale"`
	Rows     int       `json:"rows"`
	Events   int       `json:"events"`
	Users    int       `json:"users"`
	BaseRate float64   `json:"base_rate"`
	// Full is true when every feature was fitted (else the base rate alone).
	Full bool `json:"full"`
}

func (m HazardModel) standardise(x []float64) []float64 {
	z := make([]float64, len(x))
	for i, v := range x {
		if i < len(m.Scale) && m.Scale[i] > 1e-9 {
			z[i] = (v - m.Mean[i]) / m.Scale[i]
		}
	}
	return z
}

// Prob is the chance of a top-up on a day that starts in this state.
func (m HazardModel) Prob(s dayState) float64 {
	if len(m.Coef) == 0 {
		return 0
	}
	eta := m.Coef[0]
	if m.Full {
		for i, z := range m.standardise(s.features()) {
			eta += m.Coef[i+1] * z
		}
	}
	return sigmoid(eta)
}

// Driver is one input's push on a customer's top-up odds, against an average customer-day.
type Driver struct {
	Feature string  `json:"feature"`
	Effect  float64 `json:"effect"` // on the log-odds
	Value   float64 `json:"value"`  // the input, in its own unit (days, count, share)
	// Reference is what Value is measured against (the typical gap, for overdue).
	Reference *float64 `json:"reference,omitempty"`
}

// Drivers are the inputs that move this state's odds most, strongest first.
func (m HazardModel) Drivers(s dayState, top int) []Driver {
	if !m.Full {
		return nil
	}
	z := m.standardise(s.features())
	raw := s.raw()
	out := make([]Driver, 0, len(z))
	for i := range z {
		effect := m.Coef[i+1] * z[i]
		if math.Abs(effect) < 0.05 {
			continue
		}
		d := Driver{Feature: m.Features[i], Effect: effect, Value: raw[i]}
		if m.Features[i] == "overdue" {
			gap := s.TypicalGap
			d.Reference = &gap
		}
		out = append(out, d)
	}
	sort.Slice(out, func(i, j int) bool { return math.Abs(out[i].Effect) > math.Abs(out[j].Effect) })
	if len(out) > top {
		out = out[:top]
	}
	return out
}

func boolFloat(v bool) float64 {
	if v {
		return 1
	}
	return 0
}

// fitHazard fits the model to customer-days.
func fitHazard(rows []hazardRow) HazardModel {
	m := HazardModel{Features: HazardFeatures, Rows: len(rows)}
	users := map[int64]bool{}
	for _, r := range rows {
		users[r.user] = true
		if r.topup {
			m.Events++
		}
	}
	m.Users = len(users)
	if len(rows) == 0 {
		m.Coef = []float64{logit(0.01)}
		return m
	}
	m.BaseRate = float64(m.Events) / float64(len(rows))
	// The base rate, kept off 0 and 1 by half an event either way.
	m.Coef = []float64{logit((float64(m.Events) + 0.5) / (float64(len(rows)) + 1))}
	if m.Events < hazardMinEvents || m.Users < 3 {
		return m
	}
	k := len(HazardFeatures)
	xs := make([][]float64, len(rows))
	m.Mean, m.Scale = make([]float64, k), make([]float64, k)
	for i, r := range rows {
		xs[i] = r.state.features()
		for j, v := range xs[i] {
			m.Mean[j] += v / float64(len(rows))
		}
	}
	for _, x := range xs {
		for j, v := range x {
			m.Scale[j] += (v - m.Mean[j]) * (v - m.Mean[j]) / float64(len(rows))
		}
	}
	for j := range m.Scale {
		m.Scale[j] = math.Sqrt(m.Scale[j])
	}
	design := make([][]float64, len(rows))
	ys := make([]float64, len(rows))
	for i, x := range xs {
		design[i] = append([]float64{1}, m.standardise(x)...)
		ys[i] = boolFloat(rows[i].topup)
	}
	coef, ok := ridgeLogistic(design, ys, hazardLambda, m.Coef[0])
	if !ok {
		return m
	}
	m.Coef, m.Full = coef, true
	return m
}

func logit(p float64) float64 {
	p = clamp(p, 1e-9, 1-1e-9)
	return math.Log(p / (1 - p))
}

// ridgeLogistic maximises the log-likelihood minus λ/2 Σ β_j² (intercept unpenalised) by Newton's
// method with step halving.
func ridgeLogistic(x [][]float64, y []float64, lambda, intercept float64) ([]float64, bool) {
	p := len(x[0])
	beta := make([]float64, p)
	beta[0] = intercept
	objective := func(b []float64) float64 {
		ll := 0.0
		for i, row := range x {
			eta := dot(row, b)
			// log σ(η) = −log(1+e^−η); log(1−σ(η)) = −log(1+e^η)
			if y[i] > 0.5 {
				ll -= softplus(-eta)
			} else {
				ll -= softplus(eta)
			}
		}
		for j := 1; j < p; j++ {
			ll -= lambda / 2 * b[j] * b[j]
		}
		return ll
	}
	current := objective(beta)
	for iter := 0; iter < 60; iter++ {
		grad := make([]float64, p)
		hess := make([][]float64, p)
		for j := range hess {
			hess[j] = make([]float64, p)
		}
		for i, row := range x {
			mu := sigmoid(dot(row, beta))
			w := math.Max(mu*(1-mu), 1e-9)
			for j := 0; j < p; j++ {
				grad[j] += (y[i] - mu) * row[j]
				for k := 0; k <= j; k++ {
					hess[j][k] += w * row[j] * row[k]
				}
			}
		}
		for j := 0; j < p; j++ {
			for k := 0; k < j; k++ {
				hess[k][j] = hess[j][k]
			}
			if j > 0 {
				grad[j] -= lambda * beta[j]
				hess[j][j] += lambda
			}
		}
		step, ok := solveSymmetric(hess, grad)
		if !ok {
			return nil, false
		}
		t := 1.0
		var next []float64
		var value float64
		for halving := 0; halving < 30; halving++ {
			next = make([]float64, p)
			for j := range next {
				next[j] = beta[j] + t*step[j]
			}
			value = objective(next)
			if value >= current-1e-12 {
				break
			}
			t /= 2
		}
		change := 0.0
		for j := range next {
			change = math.Max(change, math.Abs(next[j]-beta[j]))
		}
		beta, current = next, value
		if change < 1e-9 {
			break
		}
	}
	for _, b := range beta {
		if math.IsNaN(b) || math.IsInf(b, 0) {
			return nil, false
		}
	}
	return beta, true
}

func dot(a, b []float64) float64 {
	s := 0.0
	for i := range a {
		s += a[i] * b[i]
	}
	return s
}

func softplus(x float64) float64 {
	if x > 30 {
		return x
	}
	return math.Log1p(math.Exp(x))
}

// prob7 is the chance of at least one top-up in the seven days that start in this state, if only
// time and the usual spend pass (the backtest's forecast).
func (m HazardModel) prob7(s dayState) float64 {
	none := 1.0
	for k := 0; k < 7; k++ {
		none *= 1 - m.Prob(s.after(float64(k)))
	}
	return 1 - none
}

// Backtest scores seven-day top-up forecasts made on past days by models fitted only to the days
// before them, against what happened, and against the base rate alone.
type Backtest struct {
	Cutoffs     int     `json:"cutoffs"`
	Predictions int     `json:"predictions"`
	Events      int     `json:"events"`
	Brier       float64 `json:"brier"`
	BaseBrier   float64 `json:"base_brier"`
	// Skill is 1 − Brier ÷ BaseBrier: above 0 the model beats the base rate.
	Skill float64 `json:"skill"`
}

// backtestHazard re-fits the model at each of the last `cutoffs` usable days.
func backtestHazard(rows []hazardRow, lastDay int64, cutoffs int) Backtest {
	var out Backtest
	if len(rows) == 0 {
		return out
	}
	topups := map[int64]map[int64]bool{}
	byDay := map[int64][]hazardRow{}
	for _, r := range rows {
		if r.topup {
			if topups[r.user] == nil {
				topups[r.user] = map[int64]bool{}
			}
			topups[r.user][r.day] = true
		}
		byDay[r.day] = append(byDay[r.day], r)
	}
	sorted := append([]hazardRow(nil), rows...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].day < sorted[j].day })
	sse, base := 0.0, 0.0
	for c := lastDay - 6 - int64(cutoffs) + 1; c <= lastDay-6; c++ {
		n := sort.Search(len(sorted), func(i int) bool { return sorted[i].day >= c })
		model := fitHazard(sorted[:n])
		if model.Events < hazardMinEvents {
			continue
		}
		out.Cutoffs++
		rate := 1 - math.Pow(1-model.BaseRate, 7)
		for _, r := range byDay[c] {
			happened := 0.0
			for k := int64(0); k < 7; k++ {
				if topups[r.user][c+k] {
					happened = 1
					break
				}
			}
			p := model.prob7(r.state)
			sse += (p - happened) * (p - happened)
			base += (rate - happened) * (rate - happened)
			out.Predictions++
			out.Events += int(happened)
		}
	}
	if out.Predictions > 0 {
		out.Brier = sse / float64(out.Predictions)
		out.BaseBrier = base / float64(out.Predictions)
		if out.BaseBrier > 0 {
			out.Skill = 1 - out.Brier/out.BaseBrier
		}
	}
	return out
}
