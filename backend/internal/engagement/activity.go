package engagement

import (
	"math"
	"sort"
)

// Activity: the beta-geometric/beta-Bernoulli (BG/BB) model of Fader, Hardie and Shang (2010,
// "Customer-Base Analysis in a Discrete-Time Noncontractual Setting", Marketing Science 29(6)),
// with one opportunity per Shanghai day. While a customer is "alive" they use AG on a day with
// probability p; before each day an alive customer stops for good with probability θ. Across
// customers p ~ Beta(α, β) and θ ~ Beta(γ, δ). The four parameters are fitted to every live
// customer's history at once (a weak log-normal prior keeps a small population sensible), and each
// customer's own history then gives their chance of still being active and their daily activity.

// ActivityParams are the BG/BB parameters.
type ActivityParams struct {
	Alpha float64 `json:"alpha"`
	Beta  float64 `json:"beta"`
	Gamma float64 `json:"gamma"`
	Delta float64 `json:"delta"`
}

// DefaultActivity is used until enough customers are known: a coin-flip daily activity and about
// one customer in a hundred stopping a day.
var DefaultActivity = ActivityParams{Alpha: 1, Beta: 1, Gamma: 0.3, Delta: 30}

// ActivityHistory is a customer's activity in BG/BB terms: after their first active day, N more
// days were observed, X of them active, the last of them TX days after the first (0 when X = 0).
type ActivityHistory struct {
	X  int `json:"x"`
	TX int `json:"tx"`
	N  int `json:"n"`
}

// historyOf builds the history from active day numbers, observed through `through` inclusive.
func historyOf(active []int64, through int64) (ActivityHistory, bool) {
	days := make([]int64, 0, len(active))
	for _, d := range active {
		if d <= through {
			days = append(days, d)
		}
	}
	if len(days) == 0 {
		return ActivityHistory{}, false
	}
	sort.Slice(days, func(i, j int) bool { return days[i] < days[j] })
	first := days[0]
	h := ActivityHistory{N: int(through - first)}
	seen := map[int64]bool{first: true}
	for _, d := range days[1:] {
		if seen[d] {
			continue
		}
		seen[d] = true
		h.X++
		h.TX = int(d - first)
	}
	return h, true
}

// logLik is log L(α, β, γ, δ | x, tx, n) (FHS 2010, eq. 5).
func (p ActivityParams) logLik(h ActivityHistory) float64 {
	x, tx, n := float64(h.X), float64(h.TX), float64(h.N)
	ab, gd := lbeta(p.Alpha, p.Beta), lbeta(p.Gamma, p.Delta)
	terms := make([]float64, 0, h.N-h.TX+1)
	terms = append(terms, lbeta(p.Alpha+x, p.Beta+n-x)-ab+lbeta(p.Gamma, p.Delta+n)-gd)
	for i := 0; i <= h.N-h.TX-1; i++ {
		fi := float64(i)
		terms = append(terms, lbeta(p.Alpha+x, p.Beta+tx-x+fi)-ab+lbeta(p.Gamma+1, p.Delta+tx+fi)-gd)
	}
	return logSumExp(terms...)
}

// PAlive is the chance the customer is still active on the day after their history ends.
func (p ActivityParams) PAlive(h ActivityHistory) float64 {
	x, n := float64(h.X), float64(h.N)
	v := lbeta(p.Alpha+x, p.Beta+n-x) - lbeta(p.Alpha, p.Beta) + lbeta(p.Gamma, p.Delta+n+1) - lbeta(p.Gamma, p.Delta) - p.logLik(h)
	return clamp(math.Exp(v), 0, 1)
}

// ExpectedActiveDays is how many of the next `days` days the customer is expected to use AG.
func (p ActivityParams) ExpectedActiveDays(h ActivityHistory, days int) float64 {
	x, n := float64(h.X), float64(h.N)
	base := lbeta(p.Alpha+x+1, p.Beta+n-x) - lbeta(p.Alpha, p.Beta) - lbeta(p.Gamma, p.Delta) - p.logLik(h)
	sum := 0.0
	for k := 1; k <= days; k++ {
		sum += math.Exp(base + lbeta(p.Gamma, p.Delta+n+float64(k)))
	}
	return sum
}

// ActivityPosterior is what one customer's history says about them, for simulation: alive with
// PAlive; if alive, p ~ Beta(PA, PB) and θ ~ Beta(TA, TB).
type ActivityPosterior struct {
	PAlive float64
	PA, PB float64
	TA, TB float64
}

// Posterior is the customer's posterior given they are alive on the next day.
func (p ActivityParams) Posterior(h ActivityHistory) ActivityPosterior {
	return ActivityPosterior{
		PAlive: p.PAlive(h),
		PA:     p.Alpha + float64(h.X), PB: p.Beta + float64(h.N-h.X),
		TA: p.Gamma, TB: p.Delta + float64(h.N) + 1,
	}
}

// ActiveDayChance is the posterior mean daily activity while alive.
func (a ActivityPosterior) ActiveDayChance() float64 { return a.PA / (a.PA + a.PB) }

// ActivityFit is a fitted population.
type ActivityFit struct {
	ActivityParams
	LogLik float64 `json:"log_likelihood"`
	Users  int     `json:"users"`
	Fitted bool    `json:"fitted"`
}

// activityPriorSD is the prior's spread on each log-parameter (centred on 1): e^±6 at two sigmas.
const activityPriorSD = 3.0

// FitActivity fits the four parameters by penalised maximum likelihood (Nelder–Mead on the
// log-parameters, restarted from the best point). Fewer than three customers keep the default.
func FitActivity(histories []ActivityHistory) ActivityFit {
	if len(histories) < 3 {
		return ActivityFit{ActivityParams: DefaultActivity, Users: len(histories)}
	}
	// Customers with the same history contribute the same term: count them once.
	counts := map[ActivityHistory]float64{}
	for _, h := range histories {
		counts[h]++
	}
	objective := func(v []float64) float64 {
		p := ActivityParams{Alpha: math.Exp(v[0]), Beta: math.Exp(v[1]), Gamma: math.Exp(v[2]), Delta: math.Exp(v[3])}
		total := 0.0
		for h, c := range counts {
			ll := p.logLik(h)
			if math.IsNaN(ll) || math.IsInf(ll, 0) {
				return math.Inf(1)
			}
			total += c * ll
		}
		prior := 0.0
		for _, x := range v {
			prior += x * x / (2 * activityPriorSD * activityPriorSD)
		}
		return -total + prior
	}
	starts := [][]float64{
		{0, 0, math.Log(0.3), math.Log(30)},
		{math.Log(0.5), math.Log(0.5), math.Log(0.5), math.Log(5)},
		{math.Log(2), math.Log(1), math.Log(1), math.Log(100)},
	}
	best, bestV := starts[0], math.Inf(1)
	for _, s := range starts {
		x, _ := nelderMead(objective, s, 0.6, 2000, 1e-10)
		x, v := nelderMead(objective, x, 0.15, 2000, 1e-12)
		if v < bestV {
			best, bestV = x, v
		}
	}
	params := ActivityParams{Alpha: math.Exp(best[0]), Beta: math.Exp(best[1]), Gamma: math.Exp(best[2]), Delta: math.Exp(best[3])}
	ll := 0.0
	for h, c := range counts {
		ll += c * params.logLik(h)
	}
	return ActivityFit{ActivityParams: params, LogLik: ll, Users: len(histories), Fitted: true}
}
