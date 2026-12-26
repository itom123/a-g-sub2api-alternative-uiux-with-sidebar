package engagement

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAmountsWeighRecentDaysAndThePopulation(t *testing.T) {
	var a amounts
	a.add(10, 3)
	a.add(40, 1)
	a.addPool([]float64{0, 100}, 2)
	require.InDelta(t, 6, a.total(), 1e-12)
	require.InDelta(t, (30+40+100)/6.0, a.mean(), 1e-12)
	require.Equal(t, 10.0, a.median())
	require.Equal(t, 100.0, a.quantile(0.95))
	require.Zero(t, amounts{}.median())
	r := newRand(8, 8)
	sum, n := 0.0, 60000
	for i := 0; i < n; i++ {
		sum += a.pick(r, a.posterior(r))
	}
	require.InDelta(t, a.mean(), sum/float64(n), 0.6, "drawn amounts average to the weighted mean")
	require.Zero(t, amounts{}.pick(r, nil), "nothing known, nothing spent")
	require.InDelta(t, 0.5, recencyWeight(7, 7), 1e-12)
}

// One heavy customer with many days does not become the population.
func TestThePoolCountsEveryCustomerTheSame(t *testing.T) {
	heavy := make([]float64, 90)
	for i := range heavy {
		heavy[i] = 500
	}
	pool := poolOf([][]float64{heavy, {1}, {2}, {3}, nil})
	require.Len(t, pool, poolAtoms)
	heavies := 0
	for _, v := range pool {
		heavies += int(boolFloat(v == 500))
	}
	require.Equal(t, poolAtoms/4, heavies)
	require.Nil(t, poolOf(nil))
}
