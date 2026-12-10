package engagement

import (
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// ---------------------------------------------------------------- activity (BG/BB)

// Every possible run of n days after the first, weighted by the likelihood of its (x, tx, n),
// adds up to one: the likelihood is a proper distribution over histories.
func TestActivityLikelihoodIsADistribution(t *testing.T) {
	p := ActivityParams{Alpha: 1.204, Beta: 0.750, Gamma: 0.657, Delta: 2.783}
	for _, n := range []int{0, 1, 4, 7} {
		total := 0.0
		for mask := 0; mask < 1<<n; mask++ {
			h := ActivityHistory{N: n}
			for day := 1; day <= n; day++ {
				if mask&(1<<(day-1)) != 0 {
					h.X++
					h.TX = day
				}
			}
			total += math.Exp(p.logLik(h))
		}
		require.InDelta(t, 1, total, 1e-9, "n=%d", n)
	}
}

func TestActivityAliveFallsWithSilence(t *testing.T) {
	p := ActivityParams{Alpha: 1.204, Beta: 0.750, Gamma: 0.657, Delta: 2.783}
	recent := p.PAlive(ActivityHistory{X: 4, TX: 10, N: 10})
	older := p.PAlive(ActivityHistory{X: 4, TX: 6, N: 10})
	oldest := p.PAlive(ActivityHistory{X: 4, TX: 4, N: 10})
	require.Greater(t, recent, older)
	require.Greater(t, older, oldest)
	require.LessOrEqual(t, recent, 1.0)
	// Active on the last day: alive through it, so only the next day's churn is in doubt.
	require.InDelta(t, (p.Delta+10)/(p.Gamma+p.Delta+10), recent, 1e-9)
}

// The sum the code uses for expected active days equals the paper's closed form.
func TestExpectedActiveDaysMatchesTheClosedForm(t *testing.T) {
	p := ActivityParams{Alpha: 1.204, Beta: 0.750, Gamma: 0.657, Delta: 2.783}
	h := ActivityHistory{X: 3, TX: 5, N: 6}
	for _, m := range []int{1, 5, 30} {
		x, n := float64(h.X), float64(h.N)
		closed := math.Exp(-p.logLik(h)) * math.Exp(lbeta(p.Alpha+x+1, p.Beta+n-x)-lbeta(p.Alpha, p.Beta)) *
			p.Delta / (p.Gamma - 1) * math.Exp(lgamma(p.Gamma+p.Delta)-lgamma(1+p.Delta)) *
			(math.Exp(lgamma(1+p.Delta+n)-lgamma(p.Gamma+p.Delta+n)) - math.Exp(lgamma(1+p.Delta+n+float64(m))-lgamma(p.Gamma+p.Delta+n+float64(m))))
		require.InDelta(t, closed, p.ExpectedActiveDays(h, m), 1e-9, "m=%d", m)
	}
}

// Fitted to customers simulated from known parameters, the fit finds them again.
func TestFitActivityRecoversKnownParameters(t *testing.T) {
	truth := ActivityParams{Alpha: 1.2, Beta: 0.75, Gamma: 0.66, Delta: 2.8}
	r := newRand(7, 11)
	var hs []ActivityHistory
	for i := 0; i < 4000; i++ {
		p := betaDraw(r, truth.Alpha, truth.Beta)
		theta := betaDraw(r, truth.Gamma, truth.Delta)
		h := ActivityHistory{N: 12}
		alive := true
		for day := 1; day <= h.N; day++ {
			if alive && r.Float64() < theta {
				alive = false
			}
			if alive && r.Float64() < p {
				h.X++
				h.TX = day
			}
		}
		hs = append(hs, h)
	}
	fit := FitActivity(hs)
	require.True(t, fit.Fitted)
	require.InDelta(t, truth.Alpha/(truth.Alpha+truth.Beta), fit.Alpha/(fit.Alpha+fit.Beta), 0.05, "mean daily activity")
	require.InDelta(t, truth.Gamma/(truth.Gamma+truth.Delta), fit.Gamma/(fit.Gamma+fit.Delta), 0.05, "mean churn")
	require.InDelta(t, math.Log(truth.Alpha), math.Log(fit.Alpha), 0.4)
	require.InDelta(t, math.Log(truth.Delta), math.Log(fit.Delta), 0.5)
	require.Equal(t, DefaultActivity, FitActivity(hs[:2]).ActivityParams, "too few customers keep the default")
}

func TestHistoryOfCountsDaysAfterTheFirst(t *testing.T) {
	h, ok := historyOf([]int64{105, 100, 103, 103}, 110)
	require.True(t, ok)
	require.Equal(t, ActivityHistory{X: 2, TX: 5, N: 10}, h)
	_, ok = historyOf([]int64{120}, 110)
	require.False(t, ok, "nothing up to the end of observation")
}

// ---------------------------------------------------------------- spend

func TestSpendShrinksThinHistoriesTowardsThePopulation(t *testing.T) {
	prior := SpendPrior{P: 1, Q: 3, Gamma: 4, ZeroShare: 0.1}
	require.InDelta(t, 2, prior.MeanPaidDay(), 1e-12)
	thin := prior.Posterior(spendSample{paidW: 1, paidSum: 50, activeW: 1})
	thick := prior.Posterior(spendSample{paidW: 60, paidSum: 3000, activeW: 60})
	require.InDelta(t, (4+50)/(1+2.0), thin.MeanPaidDay(), 1e-9, "one day of 50 is pulled most of the way back")
	require.InDelta(t, (4+3000)/(60+2.0), thick.MeanPaidDay(), 1e-9, "sixty days of 50 barely move")
	none := prior.Posterior(spendSample{})
	require.InDelta(t, prior.MeanPaidDay(), none.MeanPaidDay(), 1e-12)
	require.InDelta(t, prior.ZeroShare, none.ZeroShare, 1e-12)
	free := prior.Posterior(spendSample{zeroW: 8, activeW: 8})
	require.InDelta(t, (8+0.2)/10, free.ZeroShare, 1e-12)
}

func TestFitSpendPriorFindsThePopulation(t *testing.T) {
	r := newRand(3, 5)
	truth := SpendPrior{P: 0.8, Q: 4, Gamma: 6}
	var samples []spendSample
	for u := 0; u < 600; u++ {
		nu := gammaDraw(r, truth.Q) / truth.Gamma
		var s spendSample
		for d := 0; d < 30; d++ {
			s.activeW++
			if r.Float64() < 0.2 {
				s.zeroW++
				continue
			}
			s.paidW++
			s.paidSum += gammaDraw(r, truth.P) / nu
		}
		samples = append(samples, s)
	}
	prior := fitSpendPrior(samples)
	require.True(t, prior.Fitted)
	require.InDelta(t, truth.P, prior.P, 0.08)
	require.InDelta(t, truth.Q, prior.Q, 0.8)
	require.InDelta(t, truth.MeanPaidDay(), prior.MeanPaidDay(), 0.15)
	require.InDelta(t, 0.2, prior.ZeroShare, 0.02)
	few := fitSpendPrior([]spendSample{{paidW: 2, paidSum: 10, activeW: 2}})
	require.False(t, few.Fitted)
	require.InDelta(t, 5, few.MeanPaidDay(), 1e-9, "too few customers keep the default shape at their mean")
}

// ---------------------------------------------------------------- top-up hazard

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

// rowsWhereLowBalancesTopUp makes customer-days on which a low runway brings top-ups.
func rowsWhereLowBalancesTopUp(seed uint64, users int) []hazardRow {
	r := newRand(seed, 1)
	var rows []hazardRow
	for u := 0; u < users; u++ {
		for d := 0; d < 60; d++ {
			s := dayState{ToppedUp: r.Float64() < 0.7, SinceTopup: float64(r.IntN(40)), TypicalGap: 7, Topups: r.IntN(5),
				Balance: r.ExpFloat64() * 20, Burn: 0.5 + r.Float64()*2, Idle: float64(r.IntN(3)), Vitality: r.Float64()}
			p := 0.01
			switch {
			case s.RunwayDays() < 1:
				p = 0.35
			case s.RunwayDays() < 5:
				p = 0.12
			}
			rows = append(rows, hazardRow{user: int64(u), day: int64(d), state: s, topup: r.Float64() < p})
		}
	}
	return rows
}

func TestHazardLearnsThatLowBalancesTopUp(t *testing.T) {
	m := fitHazard(rowsWhereLowBalancesTopUp(4, 60))
	require.True(t, m.Full)
	require.Len(t, m.Coef, len(HazardFeatures)+1)
	low := dayState{ToppedUp: true, SinceTopup: 10, TypicalGap: 7, Topups: 2, Balance: 0.2, Burn: 1, Idle: 1, Vitality: 0.9}
	high := low
	high.Balance = 80
	require.Greater(t, m.Prob(low), 3*m.Prob(high))
	drivers := m.Drivers(low, 3)
	require.NotEmpty(t, drivers)
	require.Equal(t, "runway", drivers[0].Feature, "the low balance drives the odds")
	require.Positive(t, drivers[0].Effect)
}

func TestHazardFallsBackToTheBaseRateWithFewTopups(t *testing.T) {
	var rows []hazardRow
	for d := 0; d < 200; d++ {
		rows = append(rows, hazardRow{user: int64(d % 5), day: int64(d), topup: d%50 == 0})
	}
	m := fitHazard(rows)
	require.False(t, m.Full)
	require.Equal(t, 4, m.Events)
	require.InDelta(t, (4+0.5)/201.0, m.Prob(dayState{}), 1e-9)
	require.Nil(t, m.Drivers(dayState{}, 3))
}

// timelineRows are customers living day by day: a balance that the day's spend runs down and that
// tops up mostly once it is low, so a low balance persists until a top-up (as in real accounts).
func timelineRows(seed uint64, users, days int) []hazardRow {
	r := newRand(seed, 2)
	var rows []hazardRow
	for u := 0; u < users; u++ {
		burn := 0.5 + 2*r.Float64()
		s := dayState{Balance: 10 + 30*r.Float64(), Burn: burn, Vitality: 1, TypicalGap: 7}
		for d := 0; d < days; d++ {
			p := 0.01
			switch {
			case s.RunwayDays() < 1:
				p = 0.5
			case s.RunwayDays() < 5:
				p = 0.15
			}
			topup := r.Float64() < p
			rows = append(rows, hazardRow{user: int64(u), day: int64(d), state: s, topup: topup})
			if topup {
				s.Balance += 40
				s.ToppedUp, s.SinceTopup = true, 0
				s.Topups++
			}
			s.Balance = math.Max(0, s.Balance-burn*(0.5+r.Float64()))
			s.SinceTopup++
		}
	}
	return rows
}

func TestBacktestBeatsTheBaseRateWhenThereIsSignal(t *testing.T) {
	rows := timelineRows(8, 40, 90)
	bt := backtestHazard(rows, 89, 20)
	require.Positive(t, bt.Cutoffs)
	require.Positive(t, bt.Predictions)
	require.Less(t, bt.Brier, bt.BaseBrier)
	require.Positive(t, bt.Skill)
}

// ---------------------------------------------------------------- forecast

func forecastFixture() (forecastInput, HazardModel) {
	model := HazardModel{Features: HazardFeatures, Full: true,
		Coef:  []float64{-4, 0.3, 0.4, 0.2, -1.5, -0.8, 0.5, 0.2},
		Mean:  []float64{0.7, 0, 1, 2, 1, 0.2, 0.8},
		Scale: []float64{0.45, 1, 0.6, 1.5, 1, 0.4, 0.2}}
	in := forecastInput{
		activity:     ActivityPosterior{PAlive: 0.95, PA: 30, PB: 10, TA: 1, TB: 300},
		spend:        SpendPosterior{P: 1.5, Shape: 40, Rate: 2.2 * 39 / 1.5, ZeroShare: 0.05},
		balanceShare: 1,
		state:        dayState{ToppedUp: true, SinceTopup: 12, TypicalGap: 10, Topups: 3, Balance: 4, Burn: 1.6, Vitality: 0.95},
		amount:       50,
		seed:         42,
	}
	return in, model
}

func TestForecastIsReproducibleAndCoherent(t *testing.T) {
	in, model := forecastFixture()
	a := simulate(in, model, 3000, true)
	b := simulate(in, model, 3000, true)
	require.Equal(t, a, b, "the same input draws the same paths")
	require.Len(t, a.TopupCDF, HorizonDays)
	for k := 1; k < HorizonDays; k++ {
		require.GreaterOrEqual(t, a.TopupCDF[k], a.TopupCDF[k-1])
	}
	require.Equal(t, a.TopupCDF[6], a.PTopup7)
	require.Equal(t, a.TopupCDF[HorizonDays-1], a.PTopup30)
	for _, iv := range []Interval{a.Spend7, a.Spend30, a.BalanceSpend30} {
		require.LessOrEqual(t, iv.P10, iv.P50)
		require.LessOrEqual(t, iv.P50, iv.P90)
	}
	require.Len(t, a.SpendPath, HorizonDays)
	require.InDelta(t, a.Spend30.P50, a.SpendPath[HorizonDays-1].P50, 1e-9)
	require.Greater(t, a.Spend30.Mean, a.Spend7.Mean)
	require.InDelta(t, a.PTopup30*in.amount, a.ExpectedTopupAmount, 1e-9)
	// About 0.95 × 0.75 active days a day, spending about 2.2 on each paid one.
	require.InDelta(t, 30*0.95*0.75, a.ActiveDays30, 3)
	require.InDelta(t, 2.2*0.95, a.Spend30.Mean/a.ActiveDays30, 0.2)
	// A 4.0 balance at about 1.6 a day runs out within the week on most paths.
	require.Greater(t, a.PDeplete7, 0.6)
	require.NotNil(t, a.DepletionDays)
	require.Less(t, *a.DepletionDays, 4.0)
}

func TestForecastTopUpOddsFollowTheBalance(t *testing.T) {
	in, model := forecastFixture()
	low := simulate(in, model, 3000, false)
	rich := in
	rich.state.Balance = 400
	high := simulate(rich, model, 3000, false)
	require.Greater(t, low.PTopup7, high.PTopup7+0.1, "a balance about to run out tops up sooner")
	require.Less(t, high.PDeplete30, 0.05)
	require.Nil(t, high.DepletionDays)

	gone := in
	gone.activity.PAlive = 0
	quiet := simulate(gone, model, 2000, false)
	require.Zero(t, quiet.ActiveDays30)
	require.Zero(t, quiet.Spend30.Mean)

	empty := in
	empty.state.Balance = 0
	broke := simulate(empty, model, 1000, false)
	require.Equal(t, 1.0, broke.PDeplete7, "no balance is already run out")
	require.NotNil(t, broke.DepletionDays)
}

// ---------------------------------------------------------------- the whole model on a small cohort

func TestFitModelsAndViewsOnASmallCohort(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, shanghai)
	today := DayNumber(now)
	r := newRand(21, 4)
	var cohort []*customerData
	for u := int64(1); u <= 12; u++ {
		created := DayStart(today - 80)
		var ledger []DayUse
		recent := &RecentUse{BalanceUSD: map[int64]float64{}, TotalUSD: map[int64]float64{}}
		balance := 30.0
		var moves []BalanceMove
		rate := 0.2 + 0.06*float64(u)
		for d := today - 79; d <= today; d++ {
			if r.Float64() >= rate {
				continue
			}
			spend := math.Exp(0.5*r.NormFloat64()) * float64(1+u%3)
			ledger = append(ledger, DayUse{Day: d, Requests: 20, USD: spend, CNY: spend * 7, InputTokens: 1e6, OutputTokens: 1e5})
			recent.BalanceUSD[d] += spend
			recent.TotalUSD[d] += spend
			balance -= spend
			if balance < 3 {
				moves = append(moves, BalanceMove{At: DayStart(d).Add(20 * time.Hour), Amount: 40, Source: "payment"})
				balance += 40
			}
		}
		recent.Hours[21] = 10
		c := Customer{ID: u, Email: "c@x", Status: "active", Balance: math.Max(0, balance), CreatedAt: created}
		cohort = append(cohort, newCustomerData(c, ledger, moves, recent, today))
	}
	models := fitModels(cohort, today, now)
	require.True(t, models.Activity.Fitted)
	require.Equal(t, 12, models.Activity.Users)
	require.Positive(t, models.Hazard.Rows)
	require.Positive(t, models.Hazard.Events)
	require.InDelta(t, 40, models.Topup.Median, 1e-9)
	require.InDelta(t, 1, models.Share, 1e-9)
	var views []CustomerView
	for _, c := range cohort {
		p := prepare(c, models, now, today)
		v, f := p.view(models, 800, false, today)
		require.Equal(t, f, v.Forecast)
		require.True(t, v.PAlive >= 0 && v.PAlive <= 1)
		require.True(t, v.Forecast.PTopup7 >= v.Forecast.PTopup1)
		require.InDelta(t, 40, v.TypicalTopup, 1e-6)
		require.NotEmpty(t, v.Condition)
		views = append(views, v)
		d := p.detail(models, 400, today)
		require.Len(t, d.History, 60)
		require.Len(t, d.Forecast.SpendPath, HorizonDays)
		require.Equal(t, []int{20, 21, 22}, d.PeakHours, "the busiest window centres on the busiest hour")
	}
	s := summarise(views, 12, today)
	require.Equal(t, 12, s.Customers)
	require.Positive(t, s.ExpectedSpend30)
}
