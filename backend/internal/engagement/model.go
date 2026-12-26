package engagement

import (
	"math"
	"time"
)

// Models are the fitted population.
type Models struct {
	FittedAt time.Time `json:"fitted_at"`
	Version  string    `json:"version"`
	Activity Logit     `json:"activity"`
	Topup    Logit     `json:"topup"`
	Backtest Backtest  `json:"backtest"`
	// PaymentsSince is the first day a customer paid online, nil before one has.
	PaymentsSince *time.Time   `json:"payments_since"`
	TypicalTopup  float64      `json:"typical_topup"`
	Share         float64      `json:"balance_share"`
	Windows       ModelWindows `json:"windows"`

	pools pools
	live  int64
}

// ModelWindows states the windows the model reads, for the page.
type ModelWindows struct {
	TrainingDays     int     `json:"training_days"`
	ActivityHalfLife float64 `json:"activity_half_life_days"`
	SpendHalfLife    float64 `json:"spend_half_life_days"`
	HorizonDays      int     `json:"horizon_days"`
}

// ModelVersion names this model's form; bump it when the inputs or the law change.
const ModelVersion = "engagement-forecast-3"

// pools are what the population's days and top-ups look like, and what the balance pays of them.
type pools struct {
	spend, topup  []float64
	share, pseudo float64
}

// firstPaidDay is when customers could pay online: the day the first of them did (after today when
// none has).
func firstPaidDay(customers []*customerData, today int64) int64 {
	live := today + 1
	for _, c := range customers {
		if t := c.topups(); len(t) > 0 {
			live = min(live, t[0].day)
		}
	}
	return live
}

// populationShare is the part of everyone's spend before `until` that balances paid, and a typical
// day's spend.
func populationShare(customers []*customerData, until int64) (share, pseudo float64) {
	balance, total := 0.0, 0.0
	var daily []float64
	for _, c := range customers {
		if c.recent == nil {
			continue
		}
		for day, v := range c.recent.TotalUSD {
			if day >= until {
				continue
			}
			total += v
			balance += c.recent.BalanceUSD[day]
			if v > 0 {
				daily = append(daily, v)
			}
		}
	}
	share = 1
	if total > 0 {
		share = clamp(balance/total, 0, 1)
	}
	return share, math.Max(median(daily), minBurn)
}

func timelines(customers []*customerData, today int64) ([]*timeline, int64) {
	live := firstPaidDay(customers, today)
	share, pseudo := populationShare(customers, today+1)
	out := make([]*timeline, 0, len(customers))
	for _, c := range customers {
		out = append(out, timelineOf(c, live, c.share(today+1, share, pseudo)))
	}
	return out, live
}

func poolsAt(lines []*timeline, until int64) pools {
	spend, topup := make([][]float64, 0, len(lines)), make([][]float64, 0, len(lines))
	customers := make([]*customerData, 0, len(lines))
	for _, t := range lines {
		_, usd := t.spendDays(until)
		spend = append(spend, usd)
		topup = append(topup, t.topupAmounts(until))
		customers = append(customers, t.c)
	}
	p := pools{spend: poolOf(spend), topup: poolOf(topup)}
	p.share, p.pseudo = populationShare(customers, until)
	return p
}

// fitRegressions fits both regressions to the closed days before `until`.
func fitRegressions(lines []*timeline, live, until int64) Models {
	var activity, topup []logitRow
	for _, t := range lines {
		activity = append(activity, t.activityRows(until)...)
		topup = append(topup, t.topupRows(live, until)...)
	}
	return Models{Activity: fitLogit(ActivityFeatures, activity), Topup: fitLogit(TopupFeatures, topup)}
}

// fitModels fits every population model. The backtest only changes when a day closes, so the last
// one is kept while the day is the same.
func fitModels(lines []*timeline, live, today int64, now time.Time, perDraw int, kept *Backtest) Models {
	m := fitRegressions(lines, live, today)
	m.FittedAt, m.Version, m.live = now, ModelVersion, live
	m.Windows = ModelWindows{TrainingDays: trainingDays, ActivityHalfLife: activityHalfLifeDays, SpendHalfLife: spendHalfLifeDays, HorizonDays: HorizonDays}
	m.pools = poolsAt(lines, today)
	m.Share = m.pools.share
	m.TypicalTopup = median(m.pools.topup)
	if live <= today {
		since := DayStart(live)
		m.PaymentsSince = &since
	}
	if kept != nil {
		m.Backtest = *kept
	} else {
		m.Backtest = runBacktest(lines, live, today, backtestCutoffs, perDraw)
	}
	return m
}
