package engagement

import (
	"math"
	"math/rand/v2"
	"sort"
)

// Amounts: what an active day spends and what a top-up is worth. A customer's days differ by a
// thousandfold, and no simple curve fits them: a gamma or a lognormal fitted to the same days invents
// a tail nobody has seen. So nothing is fitted. The next amount is drawn from the customer's own past
// ones, recent days counting more, plus a little of what other customers' days look like (one day's
// worth), which is all a new customer has. How much each past amount should count is itself uncertain,
// and is drawn too: the Bayesian bootstrap (Rubin 1981), the posterior of a Dirichlet process prior.

const (
	spendHalfLifeDays = 7.0
	// spendPriorDays and topupPriorCount are what the population is worth against a customer's own.
	spendPriorDays  = 1.0
	topupPriorCount = 2.0
	// poolAtoms is how many equally likely values stand for the population.
	poolAtoms = 20
)

// amounts are possible values and how much each counts.
type amounts struct {
	values  []float64
	weights []float64
}

func (a *amounts) add(value, weight float64) {
	if weight > 1e-6 {
		a.values = append(a.values, value)
		a.weights = append(a.weights, weight)
	}
}

func (a *amounts) addPool(pool []float64, weight float64) {
	for _, v := range pool {
		a.add(v, weight/float64(len(pool)))
	}
}

// total is the evidence behind the values, in days or top-ups.
func (a amounts) total() float64 {
	t := 0.0
	for _, w := range a.weights {
		t += w
	}
	return t
}

func (a amounts) mean() float64 {
	s := 0.0
	for i, v := range a.values {
		s += v * a.weights[i]
	}
	if t := a.total(); t > 0 {
		return s / t
	}
	return 0
}

func (a amounts) median() float64 { return a.quantile(0.5) }

// quantile is the smallest value at least q of the weight lies at or below.
func (a amounts) quantile(q float64) float64 {
	order := make([]int, len(a.values))
	for i := range order {
		order[i] = i
	}
	sort.Slice(order, func(i, j int) bool { return a.values[order[i]] < a.values[order[j]] })
	least, run := q*a.total(), 0.0
	for _, i := range order {
		if run += a.weights[i]; run >= least-1e-12 {
			return a.values[i]
		}
	}
	return 0
}

// posterior draws one plausible set of cumulative weights.
func (a amounts) posterior(r *rand.Rand) []float64 {
	out := make([]float64, len(a.weights))
	run := 0.0
	for i, w := range a.weights {
		run += gammaDraw(r, w)
		out[i] = run
	}
	return out
}

// pick draws a value under cumulative weights from posterior.
func (a amounts) pick(r *rand.Rand, cumulative []float64) float64 {
	n := len(cumulative)
	if n == 0 || cumulative[n-1] <= 0 {
		return 0
	}
	i := sort.SearchFloat64s(cumulative, r.Float64()*cumulative[n-1])
	return a.values[min(i, n-1)]
}

// poolOf summarises the population by poolAtoms equally likely values, every customer counting the
// same however many days they bring.
func poolOf(customers [][]float64) []float64 {
	type weighted struct{ value, weight float64 }
	var all []weighted
	total := 0.0
	for _, values := range customers {
		for _, v := range values {
			all = append(all, weighted{v, 1 / float64(len(values))})
		}
		if len(values) > 0 {
			total++
		}
	}
	if len(all) == 0 {
		return nil
	}
	sort.Slice(all, func(i, j int) bool { return all[i].value < all[j].value })
	out := make([]float64, 0, poolAtoms)
	i, run := 0, all[0].weight
	for k := 0; k < poolAtoms; k++ {
		target := (float64(k) + 0.5) / poolAtoms * total
		for run < target && i < len(all)-1 {
			i++
			run += all[i].weight
		}
		out = append(out, all[i].value)
	}
	return out
}

func recencyWeight(age int64, halfLife float64) float64 {
	return math.Pow(0.5, float64(age)/halfLife)
}
