package engagement

import (
	"hash/fnv"
	"math"
	"sort"
	"time"
)

// customerData is everything the model reads about one customer.
type customerData struct {
	Customer
	days   map[int64]DayUse // merged ledger
	points map[int64]float64
	moves  []BalanceMove
	recent *RecentUse
	// active are the days with any request, oldest first.
	active []int64
}

func newCustomerData(c Customer, ledger []DayUse, moves []BalanceMove, recent *RecentUse, today int64) *customerData {
	d := &customerData{Customer: c, days: mergeDays(ledger, today), moves: moves, recent: recent}
	d.points = make(map[int64]float64, len(d.days))
	for day, u := range d.days {
		if p := PointsOf(u); p > 0 {
			d.points[day] = p
		}
		if clean(u.Requests) > 0 {
			d.active = append(d.active, day)
		}
	}
	sort.Slice(d.active, func(i, j int) bool { return d.active[i] < d.active[j] })
	return d
}

// modelled says whether the customer has anything to model: use, a top-up or a balance.
func (c *customerData) modelled() bool {
	return len(c.active) > 0 || len(c.moves) > 0 || c.Balance > 0
}

func (c *customerData) isActive(day int64) bool {
	u, ok := c.days[day]
	return ok && clean(u.Requests) > 0
}

// activityHistory is the BG/BB history: through today when today already has use, else yesterday.
func (c *customerData) activityHistory(today int64) (ActivityHistory, bool) {
	through := today - 1
	if c.isActive(today) {
		through = today
	}
	return historyOf(c.active, through)
}

// share is the part of the customer's recent spend their balance paid, pulled towards the
// population's by one typical day of spend.
func (c *customerData) share(population, pseudo float64) float64 {
	if c.recent == nil {
		return population
	}
	bal, total := 0.0, 0.0
	for _, v := range c.recent.BalanceUSD {
		bal += v
	}
	for _, v := range c.recent.TotalUSD {
		total += v
	}
	return clamp((bal+pseudo*population)/(total+pseudo), 0, 1)
}

// balanceSpend is what the balance paid on a day: usage_logs while they hold the day, else the
// ledger's spend at the customer's share.
func (c *customerData) balanceSpend(day, today int64, share float64) float64 {
	if c.recent != nil && today-day < spendWindowDays {
		return c.recent.BalanceUSD[day]
	}
	return clean(c.days[day].USD) * share
}

type flows struct{ credit, debit float64 }

func (c *customerData) flowsByDay() map[int64]flows {
	out := map[int64]flows{}
	for _, m := range c.moves {
		day := DayNumber(m.At)
		f := out[day]
		if m.Amount > 0 {
			f.credit += m.Amount
		} else {
			f.debit -= m.Amount
		}
		out[day] = f
	}
	return out
}

// topupDay is a day whose recorded balance moves add up to a credit: an administrator's same-day
// correction cancels the credit it corrects. At is the time of the day's last credit.
type topupDay struct {
	day    int64
	amount float64
	at     time.Time
}

// topups are the customer's top-up days, oldest first.
func (c *customerData) topups() []topupDay {
	byDay := map[int64]*topupDay{}
	for _, m := range c.moves {
		day := DayNumber(m.At)
		t := byDay[day]
		if t == nil {
			t = &topupDay{day: day}
			byDay[day] = t
		}
		t.amount += m.Amount
		if m.Amount > 0 && m.At.After(t.at) {
			t.at = m.At
		}
	}
	out := make([]topupDay, 0, len(byDay))
	for _, t := range byDay {
		if t.amount > 0 {
			out = append(out, *t)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].day < out[j].day })
	return out
}

// burnAt is the recent daily balance spend before `day`: weights halve every burnHalfLifeDays
// over the last burnWindowDays, counting only days since the account was opened.
func burnAt(day, opened int64, spend func(int64) float64) float64 {
	num, den := 0.0, 0.0
	for k := int64(1); k <= burnWindowDays; k++ {
		d := day - k
		if d < opened {
			break
		}
		w := math.Pow(0.5, float64(k-1)/burnHalfLifeDays)
		num += w * spend(d)
		den += w
	}
	if den == 0 {
		return 0
	}
	return num / den
}

// hazardRows reconstructs each day's opening state over the hazard window and labels the days
// with a top-up. Balances are rebuilt backwards from today's balance with the recorded top-ups and
// deductions and what the balance paid for usage; other balance movements (refunds, rebates) are not
// in these records, so the rebuilt figure is approximate and kept at zero or above for the runway.
func (c *customerData) hazardRows(today int64, share, gapLogMean float64) []hazardRow {
	opened := DayNumber(c.CreatedAt)
	start := max(opened, today-hazardWindowDays)
	if start >= today {
		return nil
	}
	flows := c.flowsByDay()
	spend := func(d int64) float64 { return c.balanceSpend(d, today, share) }
	opening := map[int64]float64{}
	end := c.Balance
	for d := today; d >= start; d-- {
		f := flows[d]
		opening[d] = end - f.credit + f.debit + spend(d)
		end = opening[d]
	}
	vitality := map[int64]float64{}
	maintain(c.points, today, func(day int64, m Momentum) { vitality[day] = m.Vitality })
	topups := c.topups()
	topupDays := map[int64]bool{}
	for _, t := range topups {
		topupDays[t.day] = true
	}
	rows := make([]hazardRow, 0, today-start)
	for d := start; d < today; d++ {
		s := dayState{Balance: math.Max(0, opening[d]), Burn: burnAt(d, opened, spend), Vitality: 1, SinceTopup: float64(d - opened), Open: float64(d - opened)}
		var before []int64
		for _, t := range topups {
			if t.day >= d {
				break
			}
			before = append(before, t.day)
		}
		if n := len(before); n > 0 {
			s.ToppedUp, s.Topups, s.SinceTopup = true, n, float64(d-before[n-1])
		}
		s.TypicalGap = typicalGap(before, gapLogMean)
		s.Idle, s.NeverActive = float64(d-opened), true
		if last, ok := c.lastActiveBefore(d); ok {
			s.Idle, s.NeverActive = float64(d-last), false
		}
		if v, ok := vitality[d-1]; ok {
			s.Vitality = v
		}
		rows = append(rows, hazardRow{user: c.ID, day: d, state: s, topup: topupDays[d]})
	}
	return rows
}

// lastActiveBefore is the last active day before `day`.
func (c *customerData) lastActiveBefore(day int64) (int64, bool) {
	i := sort.Search(len(c.active), func(i int) bool { return c.active[i] >= day })
	if i == 0 {
		return 0, false
	}
	return c.active[i-1], true
}

// typicalGap is the customer's usual days between top-up days: a geometric mean of their gaps that
// counts each earlier gap gapDecay as much as the one after it (habits change), pulled towards the
// population's (exp of gapLogMean) as if that were gapPriorWeight more gaps.
func typicalGap(days []int64, gapLogMean float64) float64 {
	sum, n, w := 0.0, 0.0, 1.0
	for i := len(days) - 1; i >= 1; i-- {
		if g := days[i] - days[i-1]; g > 0 {
			sum += w * math.Log(float64(g))
			n += w
			w *= gapDecay
		}
	}
	return math.Exp((sum + gapPriorWeight*gapLogMean) / (n + gapPriorWeight))
}

// gapDecay is how much each earlier gap counts against the one after it.
const gapDecay = 0.7

// gapLogs are the logs of the gaps between a customer's top-up days.
func (c *customerData) gapLogs() []float64 {
	topups := c.topups()
	var out []float64
	for i := 1; i < len(topups); i++ {
		if g := topups[i].day - topups[i-1].day; g > 0 {
			out = append(out, math.Log(float64(g)))
		}
	}
	return out
}

// stateNow is the customer's state at this moment.
func (c *customerData) stateNow(now time.Time, today int64, share, gapLogMean float64, momentum Momentum) dayState {
	opened := DayNumber(c.CreatedAt)
	s := dayState{Balance: c.Balance, Burn: burnAt(today, opened, func(d int64) float64 { return c.balanceSpend(d, today, share) }), Vitality: 1,
		SinceTopup: math.Max(0, now.Sub(c.CreatedAt).Hours()/24), Open: math.Max(0, now.Sub(c.CreatedAt).Hours()/24)}
	if momentum.Started {
		s.Vitality = momentum.Vitality
	}
	topups := c.topups()
	days := make([]int64, 0, len(topups))
	for _, t := range topups {
		days = append(days, t.day)
	}
	if n := len(topups); n > 0 {
		s.ToppedUp, s.Topups = true, n
		s.SinceTopup = math.Max(0, now.Sub(topups[n-1].at).Hours()/24)
	}
	s.TypicalGap = typicalGap(days, gapLogMean)
	s.Idle, s.NeverActive = float64(today-opened), true
	if n := len(c.active); n > 0 {
		s.Idle, s.NeverActive = float64(today-c.active[n-1]), false
	}
	return s
}

// Models are the fitted population.
type Models struct {
	FittedAt time.Time   `json:"fitted_at"`
	Activity ActivityFit `json:"activity"`
	Spend    SpendPrior  `json:"spend"`
	Hazard   HazardModel `json:"topup"`
	Backtest Backtest    `json:"backtest"`
	Topup    TopupAmount `json:"topup_amount"`
	Share    float64     `json:"balance_share"`
	// GapDays is the population's typical days between top-ups (exp of GapLogMean).
	GapDays    float64      `json:"typical_gap_days"`
	GapLogMean float64      `json:"-"`
	Pseudo     float64      `json:"-"`
	Version    string       `json:"version"`
	Windows    ModelWindows `json:"windows"`
}

// ModelWindows states the windows the model reads, for the page.
type ModelWindows struct {
	SpendDays    int     `json:"spend_days"`
	SpendHalf    float64 `json:"spend_half_life_days"`
	HazardDays   int     `json:"hazard_days"`
	HorizonDays  int     `json:"horizon_days"`
	BacktestDays int     `json:"backtest_days"`
}

// TopupAmount is the population's typical top-up.
type TopupAmount struct {
	Median float64 `json:"median"`
	Count  int     `json:"count"`
}

// ModelVersion names this model's form; bump it when the inputs or the law change.
const ModelVersion = "engagement-propensity-2"

const backtestCutoffs = 30

// fitModels fits every population model to the customers.
func fitModels(customers []*customerData, today int64, now time.Time) Models {
	m := Models{FittedAt: now, Version: ModelVersion, Windows: ModelWindows{SpendDays: spendWindowDays, SpendHalf: spendHalfLifeDays,
		HazardDays: hazardWindowDays, HorizonDays: HorizonDays, BacktestDays: backtestCutoffs}}
	var histories []ActivityHistory
	var samples []spendSample
	var amounts, gaps []float64
	balanceTotal, total := 0.0, 0.0
	var dailySpends []float64
	for _, c := range customers {
		if h, ok := c.activityHistory(today); ok {
			histories = append(histories, h)
		}
		samples = append(samples, spendSampleOf(c.days, today))
		for _, t := range c.topups() {
			amounts = append(amounts, t.amount)
		}
		gaps = append(gaps, c.gapLogs()...)
		if c.recent != nil {
			for _, v := range c.recent.BalanceUSD {
				balanceTotal += v
			}
			for _, v := range c.recent.TotalUSD {
				total += v
				if v > 0 {
					dailySpends = append(dailySpends, v)
				}
			}
		}
	}
	m.Activity = FitActivity(histories)
	m.Spend = fitSpendPrior(samples)
	m.Share = 1
	if total > 0 {
		m.Share = clamp(balanceTotal/total, 0, 1)
	}
	m.Pseudo = math.Max(median(dailySpends), minBurn)
	m.Topup = TopupAmount{Median: median(amounts), Count: len(amounts)}
	// Without two gaps to go on, a week.
	m.GapLogMean = math.Log(7)
	if len(gaps) >= 2 {
		sum := 0.0
		for _, g := range gaps {
			sum += g
		}
		m.GapLogMean = sum / float64(len(gaps))
	}
	m.GapDays = math.Exp(m.GapLogMean)
	var rows []hazardRow
	for _, c := range customers {
		rows = append(rows, c.hazardRows(today, c.share(m.Share, m.Pseudo), m.GapLogMean)...)
	}
	m.Hazard = fitHazard(rows)
	m.Backtest = backtestHazard(rows, today-1, backtestCutoffs)
	return m
}

// typicalTopup is the customer's median top-up pulled towards the population's in log terms, as if
// the population's were two more top-ups.
func typicalTopup(topups []topupDay, population float64) float64 {
	var own []float64
	for _, t := range topups {
		own = append(own, t.amount)
	}
	switch {
	case len(own) == 0 && population > 0:
		return population
	case len(own) == 0:
		return 0
	case population <= 0:
		return median(own)
	}
	n := float64(len(own))
	return math.Exp((n*math.Log(median(own)) + 2*math.Log(population)) / (n + 2))
}

func seedFor(userID, today int64) uint64 {
	h := fnv.New64a()
	var b [16]byte
	for i := 0; i < 8; i++ {
		b[i] = byte(userID >> (8 * i))
		b[8+i] = byte(today >> (8 * i))
	}
	_, _ = h.Write(b[:])
	return h.Sum64()
}
