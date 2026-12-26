package engagement

import (
	"math"
	"math/rand/v2"
	"sort"
)

// The one regression both forecasts use: did the customer use AG that day (activity.go), did they
// top up that day (topup.go). Each customer-day is one trial, logistic in what was known when the
// day began (a discrete-time hazard). The population is small and one customer's days resemble each
// other, so two things keep the fit honest:
//
//   - a ridge penalty, i.e. a normal prior on every standardised coefficient, so a handful of events
//     cannot drive a coefficient to an extreme;
//   - a covariance that is robust to customers' days hanging together (the clustered sandwich of
//     Liang and Zeger 1986, with the prior's precision in its middle, so it equals the ordinary
//     posterior covariance when days really are independent). The forecasts draw their coefficients
//     from it, so their intervals carry what the data cannot settle.

// logitLambda is the ridge penalty on each standardised coefficient (not the intercept).
const logitLambda = 2.0

// logitMinEvents is the fewest events (and non-events) the full model needs; fewer fit the base rate only.
const logitMinEvents = 8

// Logit is a fitted regression.
type Logit struct {
	Features []string  `json:"features"`
	Coef     []float64 `json:"coefficients"` // intercept first, then one per standardised feature
	SE       []float64 `json:"standard_errors"`
	Mean     []float64 `json:"mean"`
	Scale    []float64 `json:"scale"`
	Rows     int       `json:"rows"`
	Events   int       `json:"events"`
	Users    int       `json:"users"`
	BaseRate float64   `json:"base_rate"`
	// Full is true when every feature was fitted (else the base rate alone).
	Full bool `json:"full"`

	chol [][]float64 // lower Cholesky factor of the coefficients' covariance
}

// logitRow is one customer-day.
type logitRow struct {
	user  int64
	day   int64
	x     []float64
	event bool
}

func fitLogit(features []string, rows []logitRow) Logit {
	m := Logit{Features: features, Rows: len(rows)}
	users := map[int64]int{}
	for _, r := range rows {
		if _, ok := users[r.user]; !ok {
			users[r.user] = len(users)
		}
		if r.event {
			m.Events++
		}
	}
	m.Users = len(users)
	n := float64(len(rows))
	// The base rate, kept off 0 and 1 by half an event either way.
	rate := (float64(m.Events) + 0.5) / (n + 1)
	if len(rows) == 0 {
		rate = 0.01
	} else {
		m.BaseRate = float64(m.Events) / n
	}
	m.Coef = []float64{logit(rate)}
	m.SE = []float64{1 / math.Sqrt((n+1)*rate*(1-rate))}
	m.chol = [][]float64{{m.SE[0]}}
	if m.Events < logitMinEvents || len(rows)-m.Events < logitMinEvents || m.Users < 3 {
		return m
	}
	k := len(features)
	m.Mean, m.Scale = make([]float64, k), make([]float64, k)
	for _, r := range rows {
		for j, v := range r.x {
			m.Mean[j] += v / n
		}
	}
	for _, r := range rows {
		for j, v := range r.x {
			m.Scale[j] += (v - m.Mean[j]) * (v - m.Mean[j]) / n
		}
	}
	for j := range m.Scale {
		m.Scale[j] = math.Sqrt(m.Scale[j])
	}
	design := make([][]float64, len(rows))
	ys := make([]float64, len(rows))
	cluster := make([]int, len(rows))
	for i, r := range rows {
		design[i] = m.standardised(r.x)
		ys[i] = boolFloat(r.event)
		cluster[i] = users[r.user]
	}
	coef, ok := ridgeLogistic(design, ys, logitLambda, m.Coef[0])
	if !ok {
		return m
	}
	cov, ok := clusteredCovariance(design, ys, cluster, len(users), coef, logitLambda)
	if !ok {
		return m
	}
	chol, ok := cholesky(cov)
	if !ok {
		return m
	}
	m.Coef, m.chol, m.Full = coef, chol, true
	m.SE = make([]float64, len(coef))
	for j := range coef {
		m.SE[j] = math.Sqrt(cov[j][j])
	}
	return m
}

// standardised is the design row: a one, then every feature on the scale it was fitted on.
func (m Logit) standardised(x []float64) []float64 {
	z := make([]float64, len(x)+1)
	z[0] = 1
	for i, v := range x {
		if m.Scale[i] > 1e-9 {
			z[i+1] = (v - m.Mean[i]) / m.Scale[i]
		}
	}
	return z
}

// Prob is the chance of the event at the fitted coefficients.
func (m Logit) Prob(x []float64) float64 { return m.probAt(m.Coef, x) }

func (m Logit) probAt(coef, x []float64) float64 {
	if len(coef) == 0 {
		return 0
	}
	eta := coef[0]
	if m.Full {
		for i, v := range x {
			if m.Scale[i] > 1e-9 {
				eta += coef[i+1] * (v - m.Mean[i]) / m.Scale[i]
			}
		}
	}
	return sigmoid(eta)
}

// draw is one set of coefficients the data leave plausible.
func (m Logit) draw(r *rand.Rand) []float64 {
	z := make([]float64, len(m.Coef))
	for i := range z {
		z[i] = r.NormFloat64()
	}
	out := append([]float64(nil), m.Coef...)
	for i := range out {
		for j := 0; j <= i && i < len(m.chol); j++ {
			out[i] += m.chol[i][j] * z[j]
		}
	}
	return out
}

// Driver is one input's push on a customer's odds, against an average customer-day.
type Driver struct {
	Feature string  `json:"feature"`
	Effect  float64 `json:"effect"` // on the log-odds
	Value   float64 `json:"value"`  // the input, in its own unit
}

// drivers are the inputs that move the odds most, strongest first; raw are the inputs in their own units.
func (m Logit) drivers(x, raw []float64) []Driver {
	if !m.Full {
		return nil
	}
	z := m.standardised(x)
	out := make([]Driver, 0, len(x))
	for i := range x {
		if effect := m.Coef[i+1] * z[i+1]; math.Abs(effect) >= 0.05 {
			out = append(out, Driver{Feature: m.Features[i], Effect: effect, Value: raw[i]})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return math.Abs(out[i].Effect) > math.Abs(out[j].Effect) })
	return out
}

func boolFloat(v bool) float64 {
	if v {
		return 1
	}
	return 0
}

func logit(p float64) float64 {
	p = clamp(p, 1e-9, 1-1e-9)
	return math.Log(p / (1 - p))
}

// information is the penalised log-likelihood's negative second derivative at beta.
func information(x [][]float64, beta []float64, lambda float64) [][]float64 {
	p := len(beta)
	h := make([][]float64, p)
	for j := range h {
		h[j] = make([]float64, p)
	}
	for _, row := range x {
		mu := sigmoid(dot(row, beta))
		w := math.Max(mu*(1-mu), 1e-9)
		for j := 0; j < p; j++ {
			for k := 0; k <= j; k++ {
				h[j][k] += w * row[j] * row[k]
			}
		}
	}
	for j := 0; j < p; j++ {
		for k := 0; k < j; k++ {
			h[k][j] = h[j][k]
		}
		if j > 0 {
			h[j][j] += lambda
		}
	}
	return h
}

// clusteredCovariance is H⁻¹ (Σ_c g_c g_cᵀ · C/(C−1) + Λ) H⁻¹, g_c a customer's summed score.
func clusteredCovariance(x [][]float64, y []float64, cluster []int, clusters int, beta []float64, lambda float64) ([][]float64, bool) {
	p := len(beta)
	scores := make([][]float64, clusters)
	for c := range scores {
		scores[c] = make([]float64, p)
	}
	for i, row := range x {
		e := y[i] - sigmoid(dot(row, beta))
		for j, v := range row {
			scores[cluster[i]][j] += e * v
		}
	}
	middle := make([][]float64, p)
	small := float64(clusters) / math.Max(1, float64(clusters-1))
	for j := range middle {
		middle[j] = make([]float64, p)
		for k := range middle[j] {
			for _, g := range scores {
				middle[j][k] += small * g[j] * g[k]
			}
		}
		if j > 0 {
			middle[j][j] += lambda
		}
	}
	h := information(x, beta, lambda)
	// H⁻¹ M, column by column, then (H⁻¹ M) H⁻¹ by symmetry.
	solve := func(m [][]float64) ([][]float64, bool) {
		out := make([][]float64, p)
		for j := range out {
			out[j] = make([]float64, p)
		}
		for c := 0; c < p; c++ {
			column := make([]float64, p)
			for r := range column {
				column[r] = m[r][c]
			}
			s, ok := solveSymmetric(h, column)
			if !ok {
				return nil, false
			}
			for r := range s {
				out[r][c] = s[r]
			}
		}
		return out, true
	}
	left, ok := solve(middle)
	if !ok {
		return nil, false
	}
	cov, ok := solve(transpose(left))
	if !ok {
		return nil, false
	}
	for j := 0; j < p; j++ {
		for k := 0; k < j; k++ {
			v := (cov[j][k] + cov[k][j]) / 2
			cov[j][k], cov[k][j] = v, v
		}
	}
	return cov, true
}

func transpose(a [][]float64) [][]float64 {
	out := make([][]float64, len(a))
	for i := range out {
		out[i] = make([]float64, len(a))
		for j := range a {
			out[i][j] = a[j][i]
		}
	}
	return out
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
		for i, row := range x {
			e := y[i] - sigmoid(dot(row, beta))
			for j, v := range row {
				grad[j] += e * v
			}
		}
		for j := 1; j < p; j++ {
			grad[j] -= lambda * beta[j]
		}
		step, ok := solveSymmetric(information(x, beta, lambda), grad)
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
