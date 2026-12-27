package engagement

import (
	"math"
	"sort"
	"time"
)

// CustomerView is one customer's line on the page.
type CustomerView struct {
	UserID   int64   `json:"user_id"`
	Email    string  `json:"email"`
	Username string  `json:"username"`
	Balance  float64 `json:"balance"`

	// Where they stand (state.go) and who they are (profile.go).
	Condition string  `json:"condition"`
	Score     float64 `json:"score"`
	Change    *Change `json:"change"`
	Profile   Profile `json:"profile"`

	// What they have done so far (kept.go).
	Level          int        `json:"level"`
	LevelProgress  float64    `json:"level_progress"`
	LifetimePoints float64    `json:"lifetime_points"`
	Points30       float64    `json:"points_30d"`
	Engagement     Engagement `json:"engagement"`

	// Spending habits.
	ExpectedDailySpend float64    `json:"expected_daily_spend"`
	MeanActiveDay      float64    `json:"mean_active_day"`
	BalanceShare       float64    `json:"balance_share"`
	ActiveDays30       int        `json:"active_days_30d"`
	Spend30            float64    `json:"spend_30d"`
	LastActiveDay      *time.Time `json:"last_active_day"`
	HistoryDays        int        `json:"history_days"`

	// Balance and top-ups: what the customer paid, never an administrator's credit.
	DailyBalanceSpend float64    `json:"daily_balance_spend"`
	RunwayDays        *float64   `json:"runway_days"`
	Topups            int        `json:"topups"`
	TopupTotal        float64    `json:"topup_total"`
	LastTopupAt       *time.Time `json:"last_topup_at"`
	TypicalTopup      float64    `json:"typical_topup"`
	TopupHazard       float64    `json:"topup_hazard_today"`

	Forecast Forecast `json:"forecast"`
	Drivers  []Driver `json:"drivers"`
}

// HistoryDay is one past day on the customer's detail.
type HistoryDay struct {
	Day          time.Time `json:"day"`
	Requests     float64   `json:"requests"`
	Spend        float64   `json:"spend"`
	BalanceSpend float64   `json:"balance_spend"`
	Points       float64   `json:"points"`
	Topup        float64   `json:"topup"`
}

// CustomerDetail is one customer's whole reading.
type CustomerDetail struct {
	CustomerView
	History      []HistoryDay `json:"history"`
	Hours        []float64    `json:"hours"`
	PeakHours    []int        `json:"peak_hours"`
	Models       []ModelShare `json:"models"`
	Clients      []Share      `json:"clients"`
	TopupHistory []TopupView  `json:"topup_history"`
}

// TopupView is one past balance move: a top-up, a refund, or a credit or deduction that was neither.
type TopupView struct {
	At     time.Time `json:"at"`
	Amount float64   `json:"amount"`
	Source string    `json:"source"`
}

// Summary adds the customers up.
type Summary struct {
	Registered int `json:"registered"`
	Customers  int `json:"customers"`
	Active7    int `json:"active_7d"`
	// ExpectedActive7 is how many are expected to use AG in the coming week.
	ExpectedActive7  float64 `json:"expected_active_7d"`
	ExpectedTopups7  float64 `json:"expected_topups_7d"`
	ExpectedTopups30 float64 `json:"expected_topups_30d"`
	// The sums over customers, with 80% intervals of the sum itself.
	TopupAmount30  Interval `json:"topup_amount_30d"`
	Spend30        Interval `json:"spend_30d"`
	BalanceSpend30 Interval `json:"balance_spend_30d"`
	// PaidLast30 is what customers paid in the last thirty days, to read the forecast against.
	PaidLast30   float64 `json:"paid_last_30d"`
	Balances     float64 `json:"balances"`
	LikelyTopup7 int     `json:"likely_topup_7d"`
	Deplete7     int     `json:"deplete_7d"`
}

// Overview is the page.
type Overview struct {
	ComputedAt    time.Time      `json:"computed_at"`
	LedgerThrough time.Time      `json:"ledger_through"`
	Paths         int            `json:"paths"`
	Summary       Summary        `json:"summary"`
	Model         Models         `json:"model"`
	Customers     []CustomerView `json:"customers"`
}

// prepared is one customer ready to read: their timeline and what the simulation starts from.
type prepared struct {
	line  *timeline
	input forecastInput
}

func prepare(t *timeline, m Models) prepared {
	return prepared{line: t, input: t.inputNow(m.pools)}
}

func (p prepared) view(m Models, draws coefficients, perDraw int, detail bool, now time.Time) CustomerView {
	t, c, today := p.line, p.line.c, p.line.c.today
	f := simulate(p.input, m, draws, perDraw, HorizonDays, detail)
	change := t.change(today)
	v := CustomerView{
		UserID: c.ID, Email: c.Email, Username: c.Username, Balance: c.Balance,
		Condition: t.condition(f, change, today), Score: scoreOf(t.started, f), Change: change,
		Engagement:         EngagementOf(daysOf(c.days), today),
		ExpectedDailySpend: f.Spend30.Mean / HorizonDays, MeanActiveDay: p.input.spend.mean(), BalanceShare: p.input.balanceShare,
		DailyBalanceSpend: p.input.wallet.burn(), TypicalTopup: p.input.topup.median(),
		TopupHazard: m.Topup.Prob(p.input.wallet.features()), Forecast: f,
		Drivers: m.Topup.drivers(p.input.wallet.features(), p.input.wallet.raw()),
	}
	for _, pts := range c.points {
		v.LifetimePoints += pts
	}
	v.Level, v.LevelProgress = LevelOf(v.LifetimePoints).Index, math.Min(1, LevelProgress(v.LifetimePoints))
	for day, u := range c.days {
		if today-day < 30 {
			v.ActiveDays30 += int(boolFloat(clean(u.Requests) > 0))
			v.Spend30 += clean(u.USD)
			v.Points30 += c.points[day]
		}
	}
	if n := len(c.active); n > 0 {
		last := DayStart(c.active[n-1])
		v.LastActiveDay = &last
		v.HistoryDays = int(today - c.active[0] + 1)
	}
	if p.input.wallet.burn() >= minBurn {
		r := p.input.wallet.runwayDays()
		v.RunwayDays = &r
	}
	payer, until := payerOf(c, now, t.topups)
	v.Profile = Profile{Payer: payer, SubscriptionUntil: until, Segment: segmentOf(payer, v.Condition), Rhythm: t.rhythm(today)}
	for _, paid := range t.topups {
		v.Topups++
		v.TopupTotal += paid.amount
		at := paid.at
		v.LastTopupAt = &at
		if today-paid.day < 30 {
			v.Profile.Paid30 += paid.amount
		}
	}
	if c.recent != nil {
		if len(c.recent.Clients) > 0 {
			v.Profile.Client = &c.recent.Clients[0]
		}
		if len(c.recent.Models) > 0 {
			v.Profile.Model = &Share{Name: c.recent.Models[0].Model, Share: c.recent.Models[0].Share}
		}
	}
	return v
}

func daysOf(m map[int64]DayUse) []DayUse {
	out := make([]DayUse, 0, len(m))
	for _, u := range m {
		out = append(out, u)
	}
	return out
}

// detail is the customer's whole reading; profile is the one of the overview, whose value class needs
// every customer.
func (p prepared) detail(m Models, draws coefficients, perDraw int, profile Profile, now time.Time) CustomerDetail {
	c, today := p.line.c, p.line.c.today
	d := CustomerDetail{CustomerView: p.view(m, draws, perDraw, true, now)}
	d.Profile = profile
	paid := map[int64]float64{}
	for _, t := range p.line.topups {
		paid[t.day] = t.amount
	}
	for day := today - 59; day <= today; day++ {
		u := c.days[day]
		d.History = append(d.History, HistoryDay{Day: DayStart(day), Requests: clean(u.Requests), Spend: clean(u.USD),
			BalanceSpend: c.balanceSpend(day, p.line.share), Points: c.points[day], Topup: paid[day]})
	}
	if c.recent != nil {
		d.Hours = shares(c.recent.Hours[:])
		d.PeakHours = peakHours(c.recent.Hours)
		d.Models, d.Clients = c.recent.Models, c.recent.Clients
	}
	for _, mv := range c.moves {
		d.TopupHistory = append(d.TopupHistory, TopupView{At: mv.At, Amount: mv.Amount, Source: mv.Source})
	}
	sort.Slice(d.TopupHistory, func(i, j int) bool { return d.TopupHistory[i].At.After(d.TopupHistory[j].At) })
	return d
}

// shares turns counts into shares, smoothed by a small even prior so a thin month is not all zeros.
func shares(counts []float64) []float64 {
	total := 0.0
	for _, c := range counts {
		total += c
	}
	out := make([]float64, len(counts))
	if total <= 0 {
		return out
	}
	alpha := 0.5
	for i, c := range counts {
		out[i] = (c + alpha) / (total + alpha*float64(len(counts)))
	}
	return out
}

// peakHours is the busiest three-hour window (wrapping past midnight), its hours in order.
func peakHours(hours [24]float64) []int {
	total := 0.0
	for _, h := range hours {
		total += h
	}
	if total <= 0 {
		return nil
	}
	best, start := -1.0, 0
	for i := 0; i < 24; i++ {
		// Ties go to the window centred on its busiest hour.
		s := hours[i] + hours[(i+1)%24] + hours[(i+2)%24] + 1e-6*hours[(i+1)%24]
		if s > best {
			best, start = s, i
		}
	}
	return []int{start, (start + 1) % 24, (start + 2) % 24}
}

// summarise adds up the customers. The intervals are of the sums, path by path, so one customer's
// good month offsets another's bad one, and what the model has wrong for all of them does not cancel.
func summarise(views []CustomerView, m Models, registered int, today int64) Summary {
	s := Summary{Registered: registered, Customers: len(views)}
	var spend, balance, topup [][]float64
	for _, v := range views {
		if v.LastActiveDay != nil && today-DayNumber(*v.LastActiveDay) < 7 {
			s.Active7++
		}
		s.ExpectedActive7 += v.Forecast.PActive7
		s.ExpectedTopups7 += v.Forecast.PTopup7
		s.ExpectedTopups30 += v.Forecast.PTopup30
		s.PaidLast30 += v.Profile.Paid30
		s.Balances += v.Balance
		spend, balance, topup = append(spend, v.Forecast.paths.spend), append(balance, v.Forecast.paths.balance), append(topup, v.Forecast.paths.topup)
		if v.Forecast.PTopup7 >= 0.5 {
			s.LikelyTopup7++
		}
		if v.Balance > 0 && v.Forecast.PDeplete7 >= 0.5 {
			s.Deplete7++
		}
	}
	bySpend := m.Backtest.TotalSpend.Margin.ahead(HorizonDays)
	s.Spend30, s.BalanceSpend30 = interval(sumPaths(spend)).widened(bySpend), interval(sumPaths(balance)).widened(bySpend)
	s.TopupAmount30 = interval(sumPaths(topup)).widened(m.Backtest.TotalTopup.Margin.ahead(HorizonDays))
	return s
}
