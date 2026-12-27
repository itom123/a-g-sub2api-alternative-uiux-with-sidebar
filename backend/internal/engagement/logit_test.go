package engagement

import (
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRidgeLogisticRecoversCoefficients(t *testing.T) {
	r := newRand(9, 9)
	truth := []float64{-2, 1.2, -0.8}
	var x [][]float64
	var y []float64
	for i := 0; i < 30000; i++ {
		row := []float64{1, r.NormFloat64(), r.NormFloat64()}
		x = append(x, row)
		y = append(y, boolFloat(r.Float64() < sigmoid(dot(row, truth))))
	}
	beta, ok := ridgeLogistic(x, y, 1, 0)
	require.True(t, ok)
	for i := range truth {
		require.InDelta(t, truth[i], beta[i], 0.08, "coefficient %d", i)
	}
}

// Days that really are independent give the ordinary standard errors; customers whose days repeat
// each other give larger ones, as many times over as the copies carry nothing new.
func TestStandardErrorsKnowThatACustomersDaysHangTogether(t *testing.T) {
	r := newRand(3, 9)
	fit := func(copies int) Logit {
		var rows []logitRow
		for u := 0; u < 400; u++ {
			x := []float64{r.NormFloat64()}
			event := r.Float64() < sigmoid(-1+0.8*x[0])
			for k := 0; k < copies; k++ {
				rows = append(rows, logitRow{user: int64(u), day: int64(k), x: x, event: event})
			}
		}
		return fitLogit([]string{"x"}, rows)
	}
	once, copied := fit(1), fit(9)
	require.True(t, once.Full)
	h := information([][]float64{{1, 0}}, []float64{0, 0}, 0)
	require.InDelta(t, 0.25, h[0][0], 1e-12)
	// 400 customers are 400 observations, however often each is counted.
	require.InDelta(t, once.SE[1], copied.SE[1], 0.35*once.SE[1])
	require.InDelta(t, 0.115, once.SE[1], 0.04)
}

func TestFewEventsFitTheBaseRateAlone(t *testing.T) {
	var rows []logitRow
	for d := 0; d < 200; d++ {
		rows = append(rows, logitRow{user: int64(d % 5), day: int64(d), x: []float64{float64(d % 7), 0, 0}, event: d%50 == 0})
	}
	m := fitLogit(TopupFeatures, rows)
	require.False(t, m.Full)
	require.Equal(t, 4, m.Events)
	require.InDelta(t, (4+0.5)/201.0, m.Prob([]float64{5, 1, 1}), 1e-9)
	require.Nil(t, m.drivers([]float64{1, 1, 1}, []float64{1, 1, 1}))
	require.Len(t, m.draw(newRand(1, 1)), 1)
	none := fitLogit(TopupFeatures, nil)
	require.InDelta(t, 0.01, none.Prob([]float64{0, 0, 0}), 1e-9)
}

// The forecasts' coefficient draws spread as the standard errors say.
func TestDrawsSpreadLikeTheStandardErrors(t *testing.T) {
	r := newRand(4, 4)
	var rows []logitRow
	for i := 0; i < 1500; i++ {
		x := []float64{r.NormFloat64(), 3 + 2*r.NormFloat64()}
		rows = append(rows, logitRow{user: int64(i % 60), x: x, event: r.Float64() < sigmoid(-1+x[0]-0.3*x[1])})
	}
	m := fitLogit([]string{"a", "b"}, rows)
	require.True(t, m.Full)
	n := 20000
	sum, square := make([]float64, 3), make([]float64, 3)
	for i := 0; i < n; i++ {
		for j, v := range m.draw(r) {
			sum[j] += v
			square[j] += v * v
		}
	}
	for j := range sum {
		mu := sum[j] / float64(n)
		require.InDelta(t, m.Coef[j], mu, 0.05*math.Max(1, math.Abs(m.Coef[j])))
		require.InDelta(t, m.SE[j], math.Sqrt(square[j]/float64(n)-mu*mu), 0.05*m.SE[j])
	}
	drivers := m.drivers([]float64{2, 3}, []float64{20, 30})
	require.Equal(t, "a", drivers[0].Feature)
	require.Equal(t, 20.0, drivers[0].Value)
	require.Positive(t, drivers[0].Effect)
}
