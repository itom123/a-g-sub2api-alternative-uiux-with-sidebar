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

	// The kept engagement mathematics.
	Level            int        `json:"level"`
	LevelProgress    float64    `json:"level_progress"`
	LifetimePoints   float64    `json:"lifetime_points"`
	Points30         float64    `json:"points_30d"`
	Condition        string     `json:"condition"`
	Vitality         float64    `json:"vitality"`
	SustainableShare float64    `json:"sustainable_share"`
	Engagement       Engagement `json:"engagement"`

	// Spending habits.
	PAlive             float64    `json:"p_alive"`
	ActiveDayChance    float64    `json:"active_day_chance"`
	ExpectedDailySpend float64    `json:"expected_daily_spend"`
	MeanPaidDay        float64    `json:"mean_paid_day"`
	BalanceShare       float64    `json:"balance_share"`
	ActiveDays30       int        `json:"active_days_30d"`
	Spend30            float64    `json:"spend_30d"`
	Trend              *float64   `json:"trend"`
	LastActiveDay      *time.Time `json:"last_active_day"`
	HistoryDays        int        `json:"history_days"`

	// Balance and top-ups.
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
	Vitality     float64   `json:"vitality"`
}

// CustomerDetail is one customer's whole reading.
type CustomerDetail struct {
	CustomerView
	History      []HistoryDay      `json:"history"`
	Hours        []float64         `json:"hours"`
	Weekdays     []float64         `json:"weekdays"`
	PeakHours    []int             `json:"peak_hours"`
	Models       []ModelShare      `json:"models"`
	Momentum     Momentum          `json:"momentum"`
	Activity     ActivityHistory   `json:"activity"`
	Spend        SpendPosterior    `json:"spend"`
	TopupHistory []TopupView       `json:"topup_history"`
	Posterior    ActivityPosterior `json:"-"`
}

// TopupView is one past top-up.
type TopupView struct {
	At     time.Time `json:"at"`
	Amount float64   `json:"amount"`
	Source string    `json:"source"`
}

// Summary adds the customers up.
type Summary struct {
	Registered             int     `json:"registered"`
	Customers              int     `json:"customers"`
	Active7                int     `json:"active_7d"`
	ExpectedActive         float64 `json:"expected_active"`
	ExpectedTopups7        float64 `json:"expected_topups_7d"`
	ExpectedTopups30       float64 `json:"expected_topups_30d"`
	ExpectedTopupAmount30  float64 `json:"expected_topup_amount_30d"`
	ExpectedSpend30        float64 `json:"expected_spend_30d"`
	ExpectedBalanceSpend30 float64 `json:"expected_balance_spend_30d"`
	Balances               float64 `json:"balances"`
	LikelyTopup7           int     `json:"likely_topup_7d"`
	Deplete7               int     `json:"deplete_7d"`
	AtRisk                 int     `json:"at_risk"`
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

// prepared is one customer ready to read: their data, the simulation's input and the momentum.
type prepared struct {
	data     *customerData
	input    forecastInput
	momentum Momentum
	history  ActivityHistory
	hasHist  bool
}

func prepare(c *customerData, m Models, now time.Time, today int64) prepared {
	share := c.share(m.Share, m.Pseudo)
	momentum := Maintain(c.points, today)
	state := c.stateNow(now, today, share, m.GapLogMean, momentum)
	history, ok := c.activityHistory(today)
	var posterior ActivityPosterior
	if ok {
		posterior = m.Activity.Posterior(history)
		if c.isActive(today) {
			posterior.PAlive = 1
		}
	} else {
		// No use yet: the account's opening stands in for the first active day, so every quiet day
		// since makes a start less likely, as it would after a first use.
		opened := DayNumber(c.CreatedAt)
		posterior = m.Activity.Posterior(ActivityHistory{N: int(max(0, today-1-opened))})
	}
	return prepared{data: c, momentum: momentum, history: history, hasHist: ok, input: forecastInput{
		activity: posterior, spend: m.Spend.Posterior(spendSampleOf(c.days, today)), balanceShare: share,
		state: state, amount: typicalTopup(c.topups(), m.Topup.Median), seed: seedFor(c.ID, today),
	}}
}

func (p prepared) view(m Models, paths int, detail bool, today int64) (CustomerView, Forecast) {
	c := p.data
	f := simulate(p.input, m.Hazard, paths, detail)
	v := CustomerView{
		UserID: c.ID, Email: c.Email, Username: c.Username, Balance: c.Balance,
		LifetimePoints: p.momentum.Points, Condition: p.momentum.Condition, Vitality: p.momentum.Vitality,
		Engagement: EngagementOf(daysOf(c.days), today),
		PAlive:     p.input.activity.PAlive, ActiveDayChance: p.input.activity.ActiveDayChance(),
		MeanPaidDay: p.input.spend.MeanPaidDay(), BalanceShare: p.input.balanceShare,
		DailyBalanceSpend: p.input.state.Burn, TypicalTopup: p.input.amount,
		TopupHazard: m.Hazard.Prob(p.input.state), Forecast: f, Drivers: m.Hazard.Drivers(p.input.state, 3),
	}
	lvl := LevelOf(p.momentum.Points)
	v.Level, v.LevelProgress = lvl.Index, math.Min(1, LevelProgress(p.momentum.Points))
	if p.momentum.Earned > 0 && p.momentum.Started {
		v.SustainableShare = p.momentum.Sustainable / p.momentum.Earned
	}
	for day, pts := range c.points {
		if day > today-30 && day <= today {
			v.Points30 += pts
		}
	}
	v.ExpectedDailySpend = p.input.activity.PAlive * p.input.activity.ActiveDayChance() * p.input.spend.MeanActiveDay()
	recent7, prior28 := 0.0, 0.0
	for day, u := range c.days {
		age := today - day
		if age < 30 && clean(u.Requests) > 0 {
			v.ActiveDays30++
		}
		if age < 30 {
			v.Spend30 += clean(u.USD)
		}
		switch {
		case age >= 0 && age < 7:
			recent7 += clean(u.USD)
		case age >= 7 && age < 35:
			prior28 += clean(u.USD)
		}
	}
	if prior28 > 0 {
		t := (recent7/7)/(prior28/28) - 1
		v.Trend = &t
	}
	if n := len(c.active); n > 0 {
		last := DayStart(c.active[n-1])
		v.LastActiveDay = &last
		v.HistoryDays = int(today - c.active[0] + 1)
	}
	if p.input.state.Burn >= minBurn {
		r := p.input.state.RunwayDays()
		v.RunwayDays = &r
	}
	for _, t := range c.topups() {
		v.Topups++
		v.TopupTotal += t.amount
		at := t.at
		v.LastTopupAt = &at
	}
	return v, f
}

func daysOf(m map[int64]DayUse) []DayUse {
	out := make([]DayUse, 0, len(m))
	for _, u := range m {
		out = append(out, u)
	}
	return out
}

// detail is the customer's whole reading.
func (p prepared) detail(m Models, paths int, today int64) CustomerDetail {
	v, _ := p.view(m, paths, true, today)
	c := p.data
	d := CustomerDetail{CustomerView: v, Momentum: p.momentum, Activity: p.history, Spend: p.input.spend, Posterior: p.input.activity}
	vitality := map[int64]float64{}
	maintain(c.points, today, func(day int64, mm Momentum) { vitality[day] = mm.Vitality })
	vitality[today] = p.momentum.Vitality
	flows := c.flowsByDay()
	for day := today - 59; day <= today; day++ {
		u := c.days[day]
		h := HistoryDay{Day: DayStart(day), Requests: clean(u.Requests), Spend: clean(u.USD), Points: c.points[day],
			Topup: flows[day].credit, Vitality: 1}
		h.BalanceSpend = c.balanceSpend(day, today, p.input.balanceShare)
		if vv, ok := vitality[day]; ok {
			h.Vitality = vv
		}
		d.History = append(d.History, h)
	}
	if c.recent != nil {
		d.Hours = shares(c.recent.Hours[:])
		d.Weekdays = shares(c.recent.Weekdays[:])
		d.PeakHours = peakHours(c.recent.Hours)
		d.Models = c.recent.Models
	}
	for _, mv := range c.moves {
		d.TopupHistory = append(d.TopupHistory, TopupView(mv))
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

// summarise adds up the customers.
func summarise(views []CustomerView, registered int, today int64) Summary {
	s := Summary{Registered: registered, Customers: len(views)}
	for _, v := range views {
		if v.LastActiveDay != nil && today-DayNumber(*v.LastActiveDay) < 7 {
			s.Active7++
		}
		s.ExpectedActive += v.PAlive
		s.ExpectedTopups7 += v.Forecast.PTopup7
		s.ExpectedTopups30 += v.Forecast.PTopup30
		s.ExpectedTopupAmount30 += v.Forecast.ExpectedTopupAmount
		s.ExpectedSpend30 += v.Forecast.Spend30.Mean
		s.ExpectedBalanceSpend30 += v.Forecast.BalanceSpend30.Mean
		s.Balances += v.Balance
		if v.Forecast.PTopup7 >= 0.5 {
			s.LikelyTopup7++
		}
		if v.Balance > 0 && v.Forecast.PDeplete7 >= 0.5 {
			s.Deplete7++
		}
		if v.PAlive < 0.5 && v.ActiveDays30 > 0 {
			s.AtRisk++
		}
	}
	return s
}
