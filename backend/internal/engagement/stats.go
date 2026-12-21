package engagement

import (
	"math"
	"math/rand/v2"
	"sort"
)

// Numerical helpers: log-beta, logistic, sampling and a Nelder–Mead minimiser. Nothing here knows
// about customers.

func lbeta(a, b float64) float64 {
	la, _ := math.Lgamma(a)
	lb, _ := math.Lgamma(b)
	lab, _ := math.Lgamma(a + b)
	return la + lb - lab
}

func lgamma(x float64) float64 {
	v, _ := math.Lgamma(x)
	return v
}

// logSumExp is log(Σ exp(v)) without overflow.
func logSumExp(v ...float64) float64 {
	top := math.Inf(-1)
	for _, x := range v {
		if x > top {
			top = x
		}
	}
	if math.IsInf(top, -1) {
		return top
	}
	sum := 0.0
	for _, x := range v {
		sum += math.Exp(x - top)
	}
	return top + math.Log(sum)
}

func sigmoid(x float64) float64 {
	if x >= 0 {
		return 1 / (1 + math.Exp(-x))
	}
	e := math.Exp(x)
	return e / (1 + e)
}

func clamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

// newRand is a reproducible generator: the same customer on the same day draws the same paths, so
// figures do not flicker between refreshes that saw the same data.
func newRand(a, b uint64) *rand.Rand { return rand.New(rand.NewPCG(a, b)) }

// gammaDraw draws from Gamma(shape, 1) (Marsaglia and Tsang, with the shape < 1 boost).
func gammaDraw(r *rand.Rand, shape float64) float64 {
	if shape <= 0 || math.IsNaN(shape) {
		return 0
	}
	if shape < 1 {
		u := r.Float64()
		for u == 0 {
			u = r.Float64()
		}
		return gammaDraw(r, shape+1) * math.Pow(u, 1/shape)
	}
	d := shape - 1.0/3
	c := 1 / math.Sqrt(9*d)
	for {
		x := r.NormFloat64()
		v := 1 + c*x
		if v <= 0 {
			continue
		}
		v = v * v * v
		u := r.Float64()
		if u < 1-0.0331*x*x*x*x || math.Log(u) < 0.5*x*x+d*(1-v+math.Log(v)) {
			return d * v
		}
	}
}

// betaDraw draws from Beta(a, b).
func betaDraw(r *rand.Rand, a, b float64) float64 {
	x := gammaDraw(r, a)
	y := gammaDraw(r, b)
	if x+y == 0 {
		return a / (a + b)
	}
	return x / (x + y)
}

// quantile is the q-quantile of sorted values (linear interpolation).
func quantile(sorted []float64, q float64) float64 {
	n := len(sorted)
	if n == 0 {
		return 0
	}
	if n == 1 {
		return sorted[0]
	}
	pos := clamp(q, 0, 1) * float64(n-1)
	lo := int(math.Floor(pos))
	hi := min(lo+1, n-1)
	frac := pos - float64(lo)
	return sorted[lo]*(1-frac) + sorted[hi]*frac
}

func median(values []float64) float64 {
	if len(values) == 0 {
		return 0
	}
	s := append([]float64(nil), values...)
	sort.Float64s(s)
	return quantile(s, 0.5)
}

// nelderMead minimises f from x0 (simplex steps of `step` on every axis).
func nelderMead(f func([]float64) float64, x0 []float64, step float64, maxIter int, tol float64) ([]float64, float64) {
	n := len(x0)
	type vertex struct {
		x []float64
		v float64
	}
	eval := func(x []float64) float64 {
		v := f(x)
		if math.IsNaN(v) {
			return math.Inf(1)
		}
		return v
	}
	simplex := make([]vertex, n+1)
	simplex[0] = vertex{append([]float64(nil), x0...), eval(x0)}
	for i := 0; i < n; i++ {
		x := append([]float64(nil), x0...)
		x[i] += step
		simplex[i+1] = vertex{x, eval(x)}
	}
	point := func(base, dir []float64, t float64) []float64 {
		out := make([]float64, n)
		for i := range out {
			out[i] = base[i] + t*(dir[i]-base[i])
		}
		return out
	}
	for iter := 0; iter < maxIter; iter++ {
		sort.Slice(simplex, func(i, j int) bool { return simplex[i].v < simplex[j].v })
		if math.Abs(simplex[n].v-simplex[0].v) <= tol*(math.Abs(simplex[0].v)+tol) {
			break
		}
		centroid := make([]float64, n)
		for _, s := range simplex[:n] {
			for i := range centroid {
				centroid[i] += s.x[i] / float64(n)
			}
		}
		worst := simplex[n]
		reflected := point(centroid, worst.x, -1)
		fr := eval(reflected)
		switch {
		case fr < simplex[0].v:
			expanded := point(centroid, worst.x, -2)
			if fe := eval(expanded); fe < fr {
				simplex[n] = vertex{expanded, fe}
			} else {
				simplex[n] = vertex{reflected, fr}
			}
		case fr < simplex[n-1].v:
			simplex[n] = vertex{reflected, fr}
		default:
			contracted := point(centroid, worst.x, 0.5)
			if fr < worst.v {
				contracted = point(centroid, worst.x, -0.5)
			}
			if fc := eval(contracted); fc < math.Min(fr, worst.v) {
				simplex[n] = vertex{contracted, fc}
				continue
			}
			for i := 1; i <= n; i++ {
				x := point(simplex[0].x, simplex[i].x, 0.5)
				simplex[i] = vertex{x, eval(x)}
			}
		}
	}
	sort.Slice(simplex, func(i, j int) bool { return simplex[i].v < simplex[j].v })
	return simplex[0].x, simplex[0].v
}

// solveSymmetric solves A x = b for a small symmetric positive-definite A (Cholesky), or reports
// false when A is not positive definite.
func solveSymmetric(a [][]float64, b []float64) ([]float64, bool) {
	n := len(b)
	l := make([][]float64, n)
	for i := range l {
		l[i] = make([]float64, n)
	}
	for i := 0; i < n; i++ {
		for j := 0; j <= i; j++ {
			sum := a[i][j]
			for k := 0; k < j; k++ {
				sum -= l[i][k] * l[j][k]
			}
			if i == j {
				if sum <= 1e-12 {
					return nil, false
				}
				l[i][i] = math.Sqrt(sum)
			} else {
				l[i][j] = sum / l[j][j]
			}
		}
	}
	y := make([]float64, n)
	for i := 0; i < n; i++ {
		sum := b[i]
		for k := 0; k < i; k++ {
			sum -= l[i][k] * y[k]
		}
		y[i] = sum / l[i][i]
	}
	x := make([]float64, n)
	for i := n - 1; i >= 0; i-- {
		sum := y[i]
		for k := i + 1; k < n; k++ {
			sum -= l[k][i] * x[k]
		}
		x[i] = sum / l[i][i]
	}
	return x, true
}
