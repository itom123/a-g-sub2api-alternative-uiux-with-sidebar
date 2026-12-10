package engagement

import "math"

// Spend on an active day, in balance units (usage_logs.actual_cost): the gamma-gamma model of
// monetary value (Fader, Hardie and Lee 2005, "RFM and CLV: Using Iso-Value Curves for Customer Base
// Analysis", Journal of Marketing Research 42(4); Colombo and Jiang 1999). An active day spends
// nothing with probability z (free models, failed calls); otherwise its spend ~ Gamma(p, ν), and
// customers differ in ν ~ Gamma(q, γ). A customer's mean paid day is then a weighted average of the
// population's and their own, p(γ + Σs)/(px + q − 1): three paid days are pulled towards everyone
// else, ninety barely move. The gamma keeps a finite mean however uneven the days are (a lognormal
// fitted to the same days ran away). p, q and γ are fitted to every customer by maximum likelihood.
// Recent days count more: each day's weight halves every spendHalfLifeDays.

const (
	spendWindowDays   = 90
	spendHalfLifeDays = 30.0
	// zeroPriorWeight is how many active days of evidence the population's zero share is worth.
	zeroPriorWeight = 2.0
	// spendPriorSD is the prior's spread on each log-parameter.
	spendPriorSD = 4.0
)

// SpendPrior is the population's spend on an active day.
type SpendPrior struct {
	P         float64 `json:"p"`
	Q         float64 `json:"q"`
	Gamma     float64 `json:"gamma"`
	ZeroShare float64 `json:"zero_share"`
	Users     int     `json:"users"`
	Fitted    bool    `json:"fitted"`
}

// MeanPaidDay is the population's mean spend on a day that spends something.
func (p SpendPrior) MeanPaidDay() float64 { return p.P * p.Gamma / (p.Q - 1) }

// DefaultSpendPrior is used before three customers have spent: a mean paid day of 1.0 in balance
// units, days varying about as much as their mean (p = 1).
var DefaultSpendPrior = SpendPrior{P: 1, Q: 3, Gamma: 2, ZeroShare: 0.1}

// spendSample is one customer's recent active days, weighted by recency.
type spendSample struct {
	paidW, paidSum float64 // weight of the days that spent something, and their weighted spend
	zeroW, activeW float64 // weight of the active days that spent nothing, and of every active day
}

// spendSampleOf reads the last spendWindowDays of a merged ledger up to today.
func spendSampleOf(days map[int64]DayUse, today int64) spendSample {
	var s spendSample
	for day, u := range days {
		age := today - day
		if age < 0 || age >= spendWindowDays || clean(u.Requests) <= 0 {
			continue
		}
		w := math.Pow(0.5, float64(age)/spendHalfLifeDays)
		s.activeW += w
		if usd := clean(u.USD); usd > 0 {
			s.paidW += w
			s.paidSum += w * usd
		} else {
			s.zeroW += w
		}
	}
	return s
}

// logLik is the log-likelihood of a customer's mean paid day m̄ over x days (FHL 2005, eq. 5).
func (p SpendPrior) logLik(s spendSample) float64 {
	x := s.paidW
	m := s.paidSum / x
	px := p.P * x
	return lgamma(px+p.Q) - lgamma(px) - lgamma(p.Q) + p.Q*math.Log(p.Gamma) + (px-1)*math.Log(m) + px*math.Log(x) - (px+p.Q)*math.Log(p.Gamma+m*x)
}

// fitSpendPrior fits p, q (kept above 1, so the population has a finite mean) and γ.
func fitSpendPrior(samples []spendSample) SpendPrior {
	prior := DefaultSpendPrior
	var paid []spendSample
	zero, active, sum, weight := 0.0, 0.0, 0.0, 0.0
	for _, s := range samples {
		zero += s.zeroW
		active += s.activeW
		if s.paidW > 0 && s.paidSum > 0 {
			paid = append(paid, s)
			sum += s.paidSum
			weight += s.paidW
		}
	}
	if active > 0 {
		prior.ZeroShare = clamp(zero/active, 0.01, 0.95)
	}
	prior.Users = len(paid)
	if len(paid) < 3 {
		if weight > 0 {
			// Keep the default shape but centre it on what was spent.
			prior.Gamma = (sum / weight) * (prior.Q - 1) / prior.P
		}
		return prior
	}
	mean := sum / weight
	at := func(v []float64) SpendPrior {
		return SpendPrior{P: math.Exp(v[0]), Q: 1 + math.Exp(v[1]), Gamma: math.Exp(v[2])}
	}
	objective := func(v []float64) float64 {
		p := at(v)
		total := 0.0
		for _, s := range paid {
			total += p.logLik(s)
		}
		penalty := 0.0
		for _, x := range v {
			penalty += x * x / (2 * spendPriorSD * spendPriorSD)
		}
		if math.IsNaN(total) || math.IsInf(total, 0) {
			return math.Inf(1)
		}
		return -total + penalty
	}
	// Start where the population mean is matched: p = 1, q = 3, γ = 2·mean.
	start := []float64{0, math.Log(2), math.Log(2 * mean)}
	best, _ := nelderMead(objective, start, 0.7, 3000, 1e-11)
	best, _ = nelderMead(objective, best, 0.15, 3000, 1e-12)
	fitted := at(best)
	fitted.ZeroShare, fitted.Users, fitted.Fitted = prior.ZeroShare, len(paid), true
	return fitted
}

// SpendPosterior is one customer's spend on an active day: zero with ZeroShare, else
// Gamma(P, ν) with ν ~ Gamma(Shape, Rate).
type SpendPosterior struct {
	P         float64 `json:"p"`
	Shape     float64 `json:"shape"`
	Rate      float64 `json:"rate"`
	ZeroShare float64 `json:"zero_share"`
	// PaidDays is how many recent paid days (recency-weighted) the customer's own figures rest on.
	PaidDays float64 `json:"paid_days"`
}

// Posterior combines the population with one customer's sample.
func (p SpendPrior) Posterior(s spendSample) SpendPosterior {
	return SpendPosterior{
		P: p.P, Shape: p.Q + p.P*s.paidW, Rate: p.Gamma + s.paidSum,
		ZeroShare: (s.zeroW + zeroPriorWeight*p.ZeroShare) / (s.activeW + zeroPriorWeight),
		PaidDays:  s.paidW,
	}
}

// MeanPaidDay is the customer's expected spend on a day that spends something.
func (s SpendPosterior) MeanPaidDay() float64 { return s.P * s.Rate / math.Max(s.Shape-1, 0.05) }

// MeanActiveDay is the expected spend of an active day.
func (s SpendPosterior) MeanActiveDay() float64 { return (1 - s.ZeroShare) * s.MeanPaidDay() }
