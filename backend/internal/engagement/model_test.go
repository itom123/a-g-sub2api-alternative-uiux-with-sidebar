package engagement

import (
	"context"
	"encoding/json"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

var testNow = time.Date(2026, 12, 10, 12, 0, 0, 0, shanghai)

// person builds a customer whose use on day d (0 is the first of `days`, the last one yesterday) is
// spend(d); nothing below zero is a day without use.
type person struct {
	id      int64
	days    int
	spend   func(d int) float64
	balance float64
	moves   []BalanceMove
	subs    []Subscription
}

func (p person) data() *customerData {
	today := DayNumber(testNow)
	recent := &RecentUse{BalanceUSD: map[int64]float64{}, TotalUSD: map[int64]float64{}}
	recent.Hours[21] = 10
	recent.Clients = []Share{{Name: "Claude Code", Share: 1}}
	var ledger []DayUse
	for d := 0; d < p.days; d++ {
		day := today - int64(p.days-d)
		if v := p.spend(d); v >= 0 {
			ledger = append(ledger, DayUse{Day: day, Requests: 20, USD: v, CNY: v * 7, InputTokens: 1e6, OutputTokens: 1e5})
			recent.TotalUSD[day] = v
			if len(p.subs) == 0 {
				recent.BalanceUSD[day] = v
			}
		}
	}
	c := Customer{ID: p.id, Email: "c@x", Status: "active", Balance: p.balance, CreatedAt: DayStart(today - int64(p.days))}
	return newCustomerData(c, ledger, p.moves, p.subs, recent, today)
}

func every(n int, v float64) func(int) float64 {
	return func(d int) float64 {
		if d%n == 0 {
			return v
		}
		return -1
	}
}

// payers live day by day: they come at their own rate, spend from the balance and pay once it is low.
func payers(seed uint64, n, days int) []*customerData {
	r := newRand(seed, 4)
	today := DayNumber(testNow)
	var out []*customerData
	for u := 1; u <= n; u++ {
		rate, size := 0.25+0.7*float64(u)/float64(n), 1+3*r.Float64()
		use := make([]float64, days)
		balance := 25.0
		var moves []BalanceMove
		quits := days
		if u%4 == 0 {
			quits = days / 2
		}
		for d := range use {
			use[d] = -1
			if d >= quits || r.Float64() >= rate {
				continue
			}
			if chance := 0.6 / (1 + balance/3); r.Float64() < chance {
				moves = append(moves, BalanceMove{At: DayStart(today - int64(days-d)).Add(9 * time.Hour), Amount: 30, Source: SourcePayment})
				balance += 30
			}
			use[d] = math.Min(balance, size*math.Exp(0.6*r.NormFloat64()))
			balance -= use[d]
		}
		out = append(out, person{id: int64(u), days: days, spend: func(d int) float64 { return use[d] }, balance: balance, moves: moves}.data())
	}
	return out
}

func fitted(t *testing.T, cohort []*customerData) ([]*timeline, Models) {
	t.Helper()
	lines, live := timelines(cohort, DayNumber(testNow))
	return lines, fitModels(lines, live, DayNumber(testNow), testNow)
}

func backtested(t *testing.T, lines []*timeline, live int64, cutoffs, perDraw int) Backtest {
	t.Helper()
	bt, err := runBacktest(context.Background(), lines, live, DayNumber(testNow), cutoffs, perDraw)
	require.NoError(t, err)
	return bt
}

func viewOf(t *timeline, m Models) CustomerView {
	draws := drawCoefficients(m, drawsLive, 1)
	return prepare(t, m).view(m, draws, pathsPerDraw, false, testNow)
}

// ---------------------------------------------------------------- what counts as a top-up

func TestOnlyWhatACustomerPaidIsATopup(t *testing.T) {
	at := func(d int) time.Time { return testNow.AddDate(0, 0, -d) }
	c := person{id: 1, days: 30, spend: every(1, 1), balance: 5, moves: []BalanceMove{
		{At: at(20), Amount: 50, Source: SourceAdmin}, {At: at(15), Amount: 9, Source: SourceAffiliate}, {At: at(14), Amount: 5, Source: SourceCode},
		{At: at(10), Amount: 20, Source: SourcePayment}, {At: at(10).Add(time.Hour), Amount: 10, Source: SourcePayment}, {At: at(9), Amount: -3, Source: SourcePayment},
	}}.data()
	paid := c.topups()
	require.Len(t, paid, 1, "a gift, a correction or referral earnings are not a top-up; two orders on a day are one")
	require.Equal(t, 30.0, paid[0].amount)
	require.True(t, paid[0].at.Equal(at(10).Add(time.Hour)))

	line := timelineOf(c, paid[0].day, 1)
	i, ok := line.index(paid[0].day)
	require.True(t, ok)
	require.Zero(t, line.wallets[i].topups)
	require.Equal(t, 1.0, line.wallets[i+1].topups)
	// Backwards from today's 5: every move and a dollar a day.
	require.InDelta(t, 5+10*1-30+3, line.wallets[i].balance, 1e-9)
	require.InDelta(t, 5+30-(50+9+5+30-3), line.wallets[0].balance, 1e-9)
	require.False(t, line.activity[i].paid)
	require.True(t, line.activity[i+1].paid)
	require.Equal(t, 1.0, line.wallets[i+1].exposure, "days before anyone could pay online are not days they did not")
}

func TestTopupsAreAskedOfDaysOfUse(t *testing.T) {
	c := person{id: 1, days: 30, spend: every(3, 1), balance: 5}.data()
	line := timelineOf(c, c.active[0], 1)
	rows := line.topupRows(c.active[0], c.today)
	require.Len(t, rows, 10)
	for _, r := range rows {
		require.True(t, c.isActive(r.day))
	}
}

// A refund takes back the top-up it belongs to, and the balance it had added.
func TestARefundTakesTheTopupBack(t *testing.T) {
	at := func(d int) time.Time { return testNow.AddDate(0, 0, -d) }
	c := person{id: 1, days: 30, spend: every(1, 1), balance: 12, moves: []BalanceMove{
		{At: at(20), Amount: 50, Source: SourcePayment, Refunded: 50}, {At: at(18), Amount: -50, Source: SourceRefund},
		{At: at(10), Amount: 30, Source: SourcePayment, Refunded: 10}, {At: at(8), Amount: -10, Source: SourceRefund},
	}}.data()
	paid := c.topups()
	require.Len(t, paid, 1, "a payment paid back in full was no top-up")
	require.Equal(t, 20.0, paid[0].amount)
	line := timelineOf(c, paid[0].day, 1)
	i, _ := line.index(DayNumber(at(19)))
	require.InDelta(t, 12+19-20+50, line.wallets[i].balance, 1e-9, "between payment and refund the balance held it")
	require.InDelta(t, 12+30-20, line.wallets[0].balance, 1e-9)
}

// Renewing a lapsed subscription does not rewrite when the customer first paid.
func TestARenewalKeepsWhenTheyFirstPaid(t *testing.T) {
	ago := func(d int) time.Time { return testNow.AddDate(0, 0, -d) }
	c := person{id: 1, days: 80, spend: every(1, 1), subs: []Subscription{{Since: ago(70), Starts: ago(5), Expires: ago(-25)}}}.data()
	require.False(t, c.paidBefore(c.today-70, nil))
	require.True(t, c.paidBefore(c.today-60, nil))
}

// ---------------------------------------------------------------- the forecast

// A subscription leaves the balance alone while it runs, and only while it runs.
func TestTheBalanceShareFollowsTheSubscription(t *testing.T) {
	ago := func(d int) time.Time { return testNow.AddDate(0, 0, -d) }
	covered := func(since, expires int) *timeline {
		c := person{id: 1, days: 60, spend: every(1, 4), balance: 50, subs: []Subscription{{Since: ago(since), Starts: ago(since), Expires: ago(expires)}}}.data()
		for day, v := range c.recent.TotalUSD {
			if c.covered(day) == 0 {
				c.recent.BalanceUSD[day] = v
			}
		}
		return timelineOf(c, c.today+1, 0.5)
	}
	_, m := fitted(t, payers(5, 12, 60))
	require.Equal(t, [2]float64{1, 0}, m.pools.under)
	ended, begun, always := covered(40, 1), covered(1, -29), covered(70, -5)
	require.Greater(t, ended.inputNow(m.pools).balanceShare, 0.95, "it ended yesterday: the balance pays again")
	require.Less(t, begun.inputNow(m.pools).balanceShare, 0.3, "it began yesterday: the balance rests")
	require.Less(t, always.inputNow(m.pools).balanceShare, 0.05)
	require.Greater(t, ended.input(ended.c.today-41, m.pools).balanceShare, 0.95, "as it was before it began")
}

// Registering is not using AG: what an unused account may bring is read from how soon others began.
func TestUnusedAccountsExpectLittle(t *testing.T) {
	cohort := payers(5, 24, 70)
	for i := 0; i < 60; i++ {
		cohort = append(cohort, person{id: int64(1000 + i), days: 1 + i, spend: every(1000, -1), balance: 7.48}.data())
	}
	lines, live := timelines(cohort, DayNumber(testNow))
	m := fitModels(lines, live, DayNumber(testNow), testNow)
	require.True(t, m.Start.Full)
	require.Equal(t, 24+60, m.Start.Users)
	require.Equal(t, 24, m.Start.Events, "one first use each")
	require.Negative(t, m.Start.Coef[1], "the longer an account waits, the less likely it starts")
	draws := drawCoefficients(m, drawsLive, 1)
	forecast := func(l *timeline) Forecast {
		return simulate(l.inputNow(m.pools), m, draws, pathsPerDraw, HorizonDays, false)
	}
	unused := lines[len(lines)-1]
	in := unused.inputNow(m.pools)
	require.True(t, in.waiting)
	require.Equal(t, 60.0, in.age)
	require.Zero(t, in.activity.idle, "waiting is not a silence")
	old := forecast(unused)
	require.Less(t, old.PActive7, 0.1)
	require.Less(t, old.PTopup7, 0.03)
	require.LessOrEqual(t, old.PActive7, forecast(lines[24]).PActive7, "one just opened is likelier to start")

	// Their use counts from the first day of it, whenever that comes.
	first := lines[0].first
	require.True(t, lines[0].input(first, m.pools).waiting)
	require.False(t, lines[0].input(first+1, m.pools).waiting)
	require.Zero(t, lines[0].input(first+1, m.pools).activity.idle)

	// The backtest neither forecasts them nor gives them a place in its sample.
	with, without := backtested(t, lines, live, 3, 2), backtested(t, lines[:24], live, 3, 2)
	require.Equal(t, without.Activity, with.Activity)
	require.Equal(t, without.Topup, with.Topup)
	require.Equal(t, 24, with.Topup.Customers)
}

// A first use today starts the habit at once.
func TestAFirstUseTodayIsNoLongerWaiting(t *testing.T) {
	c := newCustomerData(Customer{ID: 1, Status: "active", Balance: 7, CreatedAt: testNow.AddDate(0, 0, -3)}, []DayUse{{Day: DayNumber(testNow), Requests: 4, USD: 0.5}}, nil, nil, nil, DayNumber(testNow))
	line := timelineOf(c, c.today+1, 1)
	require.True(t, line.input(c.today, pools{under: [2]float64{1, 0}, pseudo: 1}).waiting)
	now := line.inputNow(pools{under: [2]float64{1, 0}, pseudo: 1})
	require.False(t, now.waiting)
	require.Equal(t, 1.0, now.balanceShare)
	require.Len(t, line.startRows(c.today), 3)
	require.Len(t, line.startRows(c.today+1), 4)
	require.True(t, line.startRows(c.today + 1)[3].event)
}

// The interval of the chance is about the coefficients, not about how many paths were run.
func TestTheChancesIntervalLeavesTheSimulationsNoiseOut(t *testing.T) {
	r := newRand(3, 9)
	width := func(truth func() float64, perDraw int) float64 {
		w := weekChances{perDraw: perDraw}
		for g := 0; g < 400; g++ {
			p := truth()
			for i := 0; i < perDraw; i++ {
				w.add(boolFloat(r.Float64() < p))
			}
			w.close()
		}
		low, high := w.interval()
		return high - low
	}
	require.Less(t, width(func() float64 { return 0.3 }, 20), 0.12, "nothing is open: noise alone would show 0.26")
	open := func() float64 { return 0.2 + 0.4*r.Float64() }
	require.InDelta(t, 0.32, width(open, 20), 0.08)
	require.InDelta(t, 0.32, width(open, 1000), 0.03)
	low, high := (&weekChances{perDraw: 5}).interval()
	require.Zero(t, low+high)
}

func TestForecastIsReproducibleAndCoherent(t *testing.T) {
	lines, m := fitted(t, payers(5, 24, 70))
	require.True(t, m.Activity.Full)
	require.True(t, m.Topup.Full)
	require.Positive(t, m.Activity.Coef[1], "who came lately comes again")
	require.Negative(t, m.Topup.Coef[3], "a full balance needs no top-up")
	draws := drawCoefficients(m, drawsLive, 1)
	for _, line := range lines[16:] {
		in := line.inputNow(m.pools)
		a := simulate(in, m, draws, pathsPerDraw, HorizonDays, true)
		require.Equal(t, a, simulate(in, m, draws, pathsPerDraw, HorizonDays, true), "the same input draws the same paths")
		require.Len(t, a.TopupCDF, HorizonDays)
		for k := 1; k < HorizonDays; k++ {
			require.GreaterOrEqual(t, a.TopupCDF[k], a.TopupCDF[k-1])
		}
		require.Equal(t, a.TopupCDF[6], a.PTopup7)
		require.Equal(t, a.TopupCDF[HorizonDays-1], a.PTopup30)
		require.LessOrEqual(t, a.PTopup7Low, a.PTopup7+0.05)
		require.GreaterOrEqual(t, a.PTopup7High, a.PTopup7-0.05)
		require.LessOrEqual(t, a.PTopup30, a.PActive30+1e-9, "nobody tops up without coming")
		require.GreaterOrEqual(t, a.Topups30, a.PTopup30-0.03, "every top-up counts, not just the first")
		require.GreaterOrEqual(t, a.Topups7, a.PTopup7-0.03)
		require.LessOrEqual(t, a.Topups7, a.Topups30)
		require.LessOrEqual(t, a.PActive7, a.PActive30)
		require.LessOrEqual(t, a.ActiveDays7, 7*a.PActive7+1e-9)
		for _, iv := range append([]Interval{a.Spend7, a.Spend30, a.BalanceSpend30, a.TopupAmount30}, a.SpendPath...) {
			require.LessOrEqual(t, iv.P10, iv.P50)
			require.LessOrEqual(t, iv.P50, iv.P90)
		}
		require.Len(t, a.SpendPath, HorizonDays)
		require.InDelta(t, a.Spend30.P50, a.SpendPath[HorizonDays-1].P50, 1e-9)
		require.LessOrEqual(t, a.BalanceSpend30.Mean, line.c.Balance+a.TopupAmount30.Mean+1e-6, "the balance pays no more than it holds")
	}
}

func TestForecastFollowsTheBalance(t *testing.T) {
	lines, m := fitted(t, payers(5, 24, 70))
	draws := drawCoefficients(m, drawsLive, 1)
	in := lines[22].inputNow(m.pools)
	require.Greater(t, in.wallet.burn(), 0.5)
	in.wallet.balance = 2
	low := simulate(in, m, draws, pathsPerDraw, HorizonDays, false)
	in.wallet.balance = 400
	rich := simulate(in, m, draws, pathsPerDraw, HorizonDays, false)
	require.Greater(t, low.PTopup7, rich.PTopup7+0.2, "a balance about to run out tops up sooner")
	require.Greater(t, low.PDeplete7, 0.6)
	require.NotNil(t, low.DepletionDays)
	require.Less(t, rich.PDeplete30, 0.05)
	require.Nil(t, rich.DepletionDays)
	in.wallet.balance = 0
	broke := simulate(in, m, draws, pathsPerDraw, HorizonDays, false)
	require.Equal(t, 1.0, broke.PDeplete7, "no balance is already run out")
	require.Greater(t, broke.PActive7, 0.9)
}

// A forecast made as of a day sees nothing that came later.
func TestPastForecastsSeeNothingLater(t *testing.T) {
	const days, back = 60, 20
	whole := payers(6, 12, days)
	today := DayNumber(testNow)
	cut := today - back
	lines, live := timelines(whole, today)
	m := fitRegressions(lines, live, cut)
	pools := poolsAt(lines, cut)
	for _, c := range whole {
		for day := range c.days {
			if day >= cut {
				delete(c.days, day)
				delete(c.recent.TotalUSD, day)
				delete(c.recent.BalanceUSD, day)
			}
		}
		// The balance is as it was that morning.
		for _, l := range lines {
			if l.c == c {
				i, _ := l.index(cut)
				c.Balance = l.wallets[i].balance
			}
		}
		kept, active := c.moves[:0:0], c.active[:0:0]
		for _, mv := range c.moves {
			if DayNumber(mv.At) < cut {
				kept = append(kept, mv)
			}
		}
		for _, day := range c.active {
			if day < cut {
				active = append(active, day)
			}
		}
		c.moves, c.active = kept, active
	}
	then, liveThen := timelines(whole, today)
	require.Equal(t, live, liveThen)
	require.Equal(t, m.Activity.Coef, fitRegressions(then, liveThen, cut).Activity.Coef)
	again := fitRegressions(then, liveThen, cut)
	for i := range m.Topup.Coef {
		require.InDelta(t, m.Topup.Coef[i], again.Topup.Coef[i], 1e-6)
	}
	poolsThen := poolsAt(then, cut)
	require.Equal(t, pools.spend, poolsThen.spend)
	for i := range lines {
		a, b := lines[i].input(cut, pools), then[i].input(cut, poolsThen)
		require.Equal(t, a.activity, b.activity)
		require.InDelta(t, a.wallet.balance, b.wallet.balance, 1e-6)
		require.InDelta(t, a.wallet.burn(), b.wallet.burn(), 1e-9)
		require.Equal(t, a.spend, b.spend)
		require.Equal(t, a.topup, b.topup)
	}
}

func TestBacktestBeatsTheBaseRateWhenThereIsSignal(t *testing.T) {
	lines, live := timelines(payers(8, 24, 80), DayNumber(testNow))
	bt := backtested(t, lines, live, 12, 5)
	require.Equal(t, 12, bt.Cutoffs)
	for name, s := range map[string]Score{"activity": bt.Activity, "topup": bt.Topup} {
		require.Equal(t, 24*12, s.Predictions, name)
		require.Less(t, s.Brier, s.BaseBrier, name)
		require.Positive(t, s.SkillLow, name)
		require.Less(t, s.SkillLow, s.Skill, name)
		require.Greater(t, s.SkillHigh, s.Skill, name)
		require.Greater(t, s.AUC, 0.7, name)
		require.InDelta(t, s.Observed, s.Expected, 0.3*s.Observed, name)
	}
	// Twelve days, the last one's first week just closed: 12 one-week windows, 5 two-week ones.
	require.Equal(t, 24*(12+5), bt.Spend.Windows)
	require.Equal(t, 12+5, bt.TotalSpend.Windows)
	require.Equal(t, 12+5, bt.TotalTopup.Windows)
	require.Zero(t, backtested(t, nil, 0, 5, 5).Activity.Predictions)
	stopped, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := runBacktest(stopped, lines, live, DayNumber(testNow), 12, 5)
	require.ErrorIs(t, err, context.Canceled)
}

func TestALargeSiteIsBacktestedOnAnEvenSample(t *testing.T) {
	lines, live := timelines(payers(11, backtestCustomers*3, 25), DayNumber(testNow))
	sample := evenSample(lines, backtestCustomers)
	require.Len(t, sample, backtestCustomers)
	require.Same(t, lines[0], sample[0])
	require.Same(t, lines[3*(backtestCustomers-1)], sample[backtestCustomers-1])
	require.Len(t, evenSample(lines[:7], backtestCustomers), 7)
	bt := backtested(t, lines, live, 1, 1)
	require.LessOrEqual(t, bt.Activity.Customers, backtestCustomers)
	require.Positive(t, bt.Activity.Customers)
}

func TestAUC(t *testing.T) {
	require.Equal(t, 1.0, auc([]float64{0.9, 0.8}, []float64{0.1, 0.7}))
	require.Equal(t, 0.5, auc([]float64{0.5}, []float64{0.5, 0.5}))
	require.Equal(t, 0.5, auc(nil, []float64{0.5}))
}

// ---------------------------------------------------------------- 积极度

// The failure this model replaced: whoever had built up points, or never came at all, read as active.
func TestNotEveryoneIsActive(t *testing.T) {
	cohort := payers(5, 24, 70)
	quietSince := func(silent int) func(int) float64 {
		return func(d int) float64 {
			if d < 70-silent {
				return 30
			}
			return -1
		}
	}
	cases := map[int64]person{
		101: {days: 70, spend: every(1, 5), balance: 40},       // comes every day
		102: {days: 70, spend: quietSince(12), balance: 40},    // heavy, silent for twelve days
		103: {days: 70, spend: quietSince(55), balance: 40},    // heavy, silent for eight weeks
		104: {days: 70, spend: every(1000, -1), balance: 7.48}, // never came
		105: {days: 5, spend: every(1, 2), balance: 5},         // came five days ago
		106: {days: 70, spend: func(d int) float64 { return map[bool]float64{true: 9, false: 1.5}[d < 63] }, balance: 40},
		107: {days: 70, spend: func(d int) float64 { return map[bool]float64{true: 1.5, false: 9}[d < 63] }, balance: 40},
	}
	for id, p := range cases {
		p.id = id
		cohort = append(cohort, p.data())
	}
	lines, m := fitted(t, cohort)
	got := map[int64]CustomerView{}
	for _, l := range lines {
		got[l.c.ID] = viewOf(l, m)
	}
	require.Equal(t, ConditionSteady, got[101].Condition)
	require.Greater(t, got[101].Score, 85.0)
	require.Contains(t, []string{ConditionCooling, ConditionQuiet}, got[102].Condition)
	require.Less(t, got[102].Score, 30.0)
	require.Contains(t, []string{ConditionQuiet, ConditionLapsed}, got[103].Condition)
	require.Less(t, got[103].Score, 10.0)
	require.Less(t, got[103].Forecast.PActive30, got[102].Forecast.PActive30, "the longer the silence, the less likely the return")
	require.Greater(t, got[103].LifetimePoints, 1000.0, "what they once did does not count towards now")
	require.Equal(t, ConditionNotStarted, got[104].Condition)
	require.Zero(t, got[104].Score)
	require.Nil(t, got[104].LastActiveDay)
	require.Equal(t, ConditionNew, got[105].Condition)
	require.Nil(t, got[105].Change)
	require.Equal(t, ConditionCooling, got[106].Condition)
	require.InDelta(t, 1.5/9, got[106].Change.Ratio, 0.02)
	require.Equal(t, ConditionRising, got[107].Condition)
	require.Greater(t, got[107].Change.PUp, 0.99)
}

// Customers whose days only vary, without any trend, are rarely called changed.
func TestChanceAloneIsRarelyAChange(t *testing.T) {
	r := newRand(31, 7)
	flagged, n := 0, 300
	for i := 0; i < n; i++ {
		c := person{id: int64(i), days: 45, balance: 9, spend: func(int) float64 {
			if r.Float64() < 0.2 {
				return -1
			}
			return 3 * math.Exp(0.6*r.NormFloat64())
		}}.data()
		line := timelineOf(c, c.today+1, 1)
		change := line.change(c.today)
		require.NotNil(t, change)
		require.Equal(t, change, line.change(c.today), "the same day reads the same")
		if change.PDown >= changeCertainty || change.PUp >= changeCertainty {
			flagged++
		}
	}
	require.Less(t, float64(flagged)/float64(n), 0.15)
}

// Someone back after a silence longer than both spans is not a new customer.
func TestComingBackIsNotBeingNew(t *testing.T) {
	c := person{id: 1, days: 80, balance: 40, spend: func(d int) float64 {
		if d < 20 {
			return 5
		}
		return -1
	}}.data()
	line := timelineOf(c, c.today+1, 1)
	require.Nil(t, line.change(c.today))
	coming := Forecast{PActive7: 0.9, PActive30: 1}
	require.Equal(t, ConditionSteady, line.condition(coming, nil, c.today))
	fresh := person{id: 2, days: baselineLeastDays + recentSpanDays - 1, balance: 40, spend: every(1, 5)}.data()
	require.Equal(t, ConditionNew, timelineOf(fresh, fresh.today+1, 1).condition(coming, nil, fresh.today))
	settled := person{id: 3, days: baselineLeastDays + recentSpanDays, balance: 40, spend: every(1, 5)}.data()
	require.NotNil(t, timelineOf(settled, settled.today+1, 1).change(settled.today))
}

// ---------------------------------------------------------------- 用户画像

func TestProfileSaysWhoTheCustomerIs(t *testing.T) {
	today := DayNumber(testNow)
	past, soon := testNow.AddDate(0, 0, -40), testNow.AddDate(0, 0, 20)
	subscriber := person{id: 1, days: 60, spend: every(1, 2), subs: []Subscription{{Since: past, Starts: past, Expires: soon}, {Since: soon, Starts: soon, Expires: soon.AddDate(0, 1, 0)}}}.data()
	payer, until := payerOf(subscriber, testNow, subscriber.topups())
	require.Equal(t, PayerSubscriber, payer)
	require.True(t, until.Equal(soon), "a subscription that has not begun does not count yet")
	lapsed := person{id: 2, days: 60, spend: every(1, 2), subs: []Subscription{{Since: past, Starts: past, Expires: past.AddDate(0, 0, 30)}}}.data()
	payer, until = payerOf(lapsed, testNow, nil)
	require.Equal(t, PayerTopup, payer)
	require.Nil(t, until)
	gift := person{id: 3, days: 60, spend: every(1, 2), moves: []BalanceMove{{At: past, Amount: 20, Source: SourceAdmin}}}.data()
	payer, _ = payerOf(gift, testNow, gift.topups())
	require.Equal(t, PayerTrial, payer, "a gift is not a payment")

	require.Equal(t, SegmentGrowing, segmentOf(PayerTopup, ConditionRising))
	require.Equal(t, SegmentSettled, segmentOf(PayerSubscriber, ConditionSteady))
	require.Equal(t, SegmentRecall, segmentOf(PayerSubscriber, ConditionCooling))
	require.Equal(t, SegmentWinBack, segmentOf(PayerTopup, ConditionQuiet))
	require.Equal(t, SegmentConvert, segmentOf(PayerTrial, ConditionNew))
	require.Equal(t, SegmentConvert, segmentOf(PayerTrial, ConditionCooling), "a cooling trial still comes")
	require.Equal(t, SegmentTrialOver, segmentOf(PayerTrial, ConditionLapsed))
	require.Equal(t, SegmentStart, segmentOf(PayerTrial, ConditionNotStarted))

	weekday := func(day int64) int { return int(DayStart(day).Weekday()) }
	days := func(keep func(w int) bool) func(int) float64 {
		return func(d int) float64 {
			if keep(weekday(today - int64(60-d))) {
				return 1
			}
			return -1
		}
	}
	rhythm := func(spend func(int) float64, n int) string {
		return timelineOf(person{id: 9, days: n, spend: spend}.data(), today+1, 1).rhythm(today)
	}
	require.Equal(t, RhythmWorkdays, rhythm(days(func(w int) bool { return w >= 1 && w <= 5 }), 60))
	require.Equal(t, RhythmWeekends, rhythm(days(func(w int) bool { return w == 0 || w == 6 }), 60))
	require.Equal(t, RhythmAny, rhythm(every(1, 1), 60))
	require.Equal(t, RhythmUnknown, rhythm(every(1, 1), 10), "too little to say")
}

func TestValueClassesFollowTheExpectedSpend(t *testing.T) {
	views := make([]CustomerView, 6)
	for i, v := range []float64{1, 60, 0, 25, 10, 4} {
		views[i].Forecast.Spend30.Mean = v
	}
	classifyValue(views)
	var got string
	for _, v := range views {
		got += v.Profile.ValueClass
	}
	require.Equal(t, "CACABC", got)
	require.InDelta(t, 0.6, views[1].Profile.ValueShare, 1e-12)
	none := make([]CustomerView, 1)
	classifyValue(none)
	require.Equal(t, "C", none[0].Profile.ValueClass)
}

func TestClientNames(t *testing.T) {
	for product, name := range map[string]string{"claude-cli": "Claude Code", "codex_cli_rs": "Codex", "Codex Desktop": "Codex", "OpenAI": "OpenAI SDK", "AsyncOpenAI": "OpenAI SDK", "Anthropic": "Anthropic SDK", "opencode": "opencode", " ": ""} {
		require.Equal(t, name, clientName(product), product)
	}
}

// ---------------------------------------------------------------- the page

func TestDetailAndSummary(t *testing.T) {
	cohort := payers(21, 16, 70)
	lines, m := fitted(t, cohort)
	draws := drawCoefficients(m, drawsLive, 1)
	require.Equal(t, 30.0, m.TypicalTopup)
	require.InDelta(t, 1, m.Share, 1e-9)
	require.NotNil(t, m.PaymentsSince)
	var views []CustomerView
	for _, l := range lines {
		views = append(views, prepare(l, m).view(m, draws, pathsPerDraw, false, testNow))
	}
	classifyValue(views)
	mean, paid := 0.0, 0.0
	for i, v := range views {
		require.Equal(t, 30.0, v.TypicalTopup)
		mean += v.Forecast.Spend30.Mean
		paid += v.Profile.Paid30
		d := prepare(lines[i], m).detail(m, draws, pathsPerDraw, v.Profile, testNow)
		require.Len(t, d.History, 60)
		require.Len(t, d.Forecast.SpendPath, HorizonDays)
		require.Equal(t, v.Forecast.PTopup7, d.Forecast.PTopup7, "the detail says what the list says")
		require.Equal(t, v.Condition, d.Condition)
		require.Equal(t, v.Profile, d.Profile)
		require.Equal(t, []int{20, 21, 22}, d.PeakHours, "the busiest window centres on the busiest hour")
		require.Equal(t, "Claude Code", d.Profile.Client.Name)
	}
	s := summarise(views, m, 20, DayNumber(testNow))
	require.Equal(t, 20, s.Registered)
	require.Equal(t, 16, s.Customers)
	require.InDelta(t, mean, s.Spend30.Mean, 1e-6*mean)
	require.InDelta(t, paid, s.PaidLast30, 1e-9)
	require.Less(t, s.Spend30.P10, s.Spend30.P90)
	sum := 0.0
	for _, v := range views {
		sum += v.Forecast.Spend30.P90
	}
	require.Less(t, s.Spend30.P90, sum, "one customer's good month offsets another's bad one")
	require.LessOrEqual(t, s.ExpectedActive7, 16.0)
}

// A new site has nobody to model; the page still gets an answer it can read.
func TestAnEmptySiteStillAnswers(t *testing.T) {
	lines, live := timelines(nil, DayNumber(testNow))
	m := fitModels(lines, live, DayNumber(testNow), testNow)
	require.False(t, m.Activity.Full)
	require.Nil(t, m.PaymentsSince)
	raw, err := json.Marshal(Overview{Summary: summarise(nil, m, 0, 1), Model: m})
	require.NoError(t, err)
	require.Contains(t, string(raw), `"predictions":0`)
	// Someone who only just joined, with the opening credit and nothing else.
	one := []*customerData{newCustomerData(Customer{ID: 1, Status: "active", Balance: 7.48, CreatedAt: testNow}, nil, nil, nil, nil, DayNumber(testNow))}
	lines, m = fitted(t, one)
	v := viewOf(lines[0], m)
	require.Equal(t, ConditionNotStarted, v.Condition)
	_, err = json.Marshal(v)
	require.NoError(t, err)
}
