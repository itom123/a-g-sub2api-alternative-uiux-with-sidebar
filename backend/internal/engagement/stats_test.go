package engagement

import (
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNelderMeadFindsTheRosenbrockValley(t *testing.T) {
	rosen := func(v []float64) float64 {
		return (1-v[0])*(1-v[0]) + 100*(v[1]-v[0]*v[0])*(v[1]-v[0]*v[0])
	}
	x, f := nelderMead(rosen, []float64{-1.2, 1}, 0.5, 5000, 1e-14)
	require.InDelta(t, 1, x[0], 1e-3)
	require.InDelta(t, 1, x[1], 1e-3)
	require.Less(t, f, 1e-6)
}

func TestSolveSymmetric(t *testing.T) {
	a := [][]float64{{4, 1, 0}, {1, 3, 1}, {0, 1, 2}}
	want := []float64{1, -2, 3}
	b := []float64{4*1 + 1*-2, 1*1 + 3*-2 + 1*3, 1*-2 + 2*3}
	x, ok := solveSymmetric(a, b)
	require.True(t, ok)
	for i := range want {
		require.InDelta(t, want[i], x[i], 1e-12)
	}
	_, ok = solveSymmetric([][]float64{{1, 2}, {2, 1}}, []float64{1, 1})
	require.False(t, ok, "not positive definite")
}

func TestSamplersHaveTheRightMeans(t *testing.T) {
	r := newRand(1, 2)
	for _, c := range []struct{ a, b float64 }{{0.4, 2}, {3, 1.5}, {30, 70}} {
		sum := 0.0
		for i := 0; i < 40000; i++ {
			sum += betaDraw(r, c.a, c.b)
		}
		require.InDelta(t, c.a/(c.a+c.b), sum/40000, 0.01, "Beta(%v, %v)", c.a, c.b)
	}
	for _, shape := range []float64{0.3, 1, 4.5} {
		sum := 0.0
		for i := 0; i < 40000; i++ {
			sum += gammaDraw(r, shape)
		}
		require.InDelta(t, shape, sum/40000, 0.05*math.Max(1, shape), "Gamma(%v)", shape)
	}
}

func TestQuantileAndHelpers(t *testing.T) {
	require.Equal(t, 2.5, quantile([]float64{1, 2, 3, 4}, 0.5))
	require.Equal(t, 1.0, quantile([]float64{1, 2, 3, 4}, 0))
	require.Equal(t, 3.0, median([]float64{5, 1, 3}))
	require.InDelta(t, math.Log(3), logSumExp(0, 0, 0), 1e-12)
	require.InDelta(t, 0.5, sigmoid(0), 1e-12)
	require.InDelta(t, 1, sigmoid(800), 1e-12)
	require.InDelta(t, 0, sigmoid(-800), 1e-12)
}
