// Package engagement keeps the user-engagement mathematics of the retired Usage Town (用量小镇)
// internal beta and builds on it a statistical model of each customer's spending habits and of
// their next top-up.
//
// The town game was taken offline on 10 December 2026 as a failed internal beta
// (docs/fork/USAGE-TOWN-SUNSET.md). What survives is the arithmetic that measured how actively a
// customer uses AG, unchanged and still checked against the engine's frozen answers
// (testdata/kept_math_golden.json):
//
//   - 工分 (points): 6 for a day of any use plus linear shares of spend and weighted token work;
//   - the ladder: lifetime points to a level (0–11) and a scale;
//   - the momentum law (the town's upkeep law): a scale S costs u·S^1.5 points a day from a
//     reserve that the customer's own points fill; unpaid days shrink the kept scale, fed days
//     regrow it, so vitality = kept ÷ earned tells whether recent use sustains past use;
//   - continuity: qualifying weeks, commitment (0–4) and tenure.
//
// The statistical layer (activity.go, spend.go, hazard.go, forecast.go) turns these measurements,
// the permanent daily ledger, balances and top-ups into probabilities. See
// docs/fork/ENGAGEMENT-PROPENSITY.md.
package engagement

import (
	"math"
	"time"
)

// ---------------------------------------------------------------- 工分 (points)

// The points law (town/src/points.ts at ag-town-21): a presence grant for any day of use plus
// linear rewards for spend and for weighted token work, calibrated on production's median day
// (¥15 and 5M weighted tokens earn 6 + 40 + 40 points).
const (
	ActiveDayPoints  = 6.0
	SpendPoints      = 40.0
	WorkPoints       = 40.0
	ReferenceCNY     = 15.0
	ReferenceWork    = 5_000_000.0
	WeightInput      = 1.0
	WeightOutput     = 4.0
	WeightCacheWrite = 1.25
	WeightCacheRead  = 0.1
	TypicalDayPoints = ActiveDayPoints + SpendPoints + WorkPoints
)

// DayUse is one Asia/Shanghai calendar day of a customer's use, as the permanent ledger keeps it.
type DayUse struct {
	// Day is the Shanghai calendar day number (days since 1970-01-01 there).
	Day      int64
	Requests float64
	// CNY is the day's spend in yuan (the ledger converts at the weekly rate it saw); USD is the same
	// spend in balance units (usage_logs.actual_cost).
	CNY              float64
	USD              float64
	InputTokens      float64
	OutputTokens     float64
	CacheWriteTokens float64
	CacheReadTokens  float64
}

func clean(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
		return 0
	}
	return v
}

// WorkOf is a day's weighted token work.
func WorkOf(u DayUse) float64 {
	return WeightInput*clean(u.InputTokens) + WeightOutput*clean(u.OutputTokens) +
		WeightCacheWrite*clean(u.CacheWriteTokens) + WeightCacheRead*clean(u.CacheReadTokens)
}

// PointsOf is what a day of use earns (0 for a day without use).
func PointsOf(u DayUse) float64 {
	work := WorkOf(u)
	cny := clean(u.CNY)
	if clean(u.Requests) == 0 && cny == 0 && work == 0 {
		return 0
	}
	return ActiveDayPoints + SpendPoints*(cny/ReferenceCNY) + WorkPoints*(work/ReferenceWork)
}

// ---------------------------------------------------------------- days

var shanghai = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Shanghai"); err == nil {
		return loc
	}
	return time.FixedZone("CST", 8*3600)
}()

// DayNumber is a moment's Asia/Shanghai calendar day as a whole number of days.
func DayNumber(t time.Time) int64 {
	y, m, d := t.In(shanghai).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC).Unix() / 86400
}

// DayStart is the start of a day number in Asia/Shanghai.
func DayStart(day int64) time.Time {
	t := time.Unix(day*86400, 0).UTC()
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, shanghai)
}

// mergeDays adds up rows for the same day (a day's points come from its whole use) and drops days
// after `today`.
func mergeDays(days []DayUse, today int64) map[int64]DayUse {
	out := make(map[int64]DayUse, len(days))
	for _, d := range days {
		if d.Day > today {
			continue
		}
		u := out[d.Day]
		u.Day = d.Day
		u.Requests += clean(d.Requests)
		u.CNY += clean(d.CNY)
		u.USD += clean(d.USD)
		u.InputTokens += clean(d.InputTokens)
		u.OutputTokens += clean(d.OutputTokens)
		u.CacheWriteTokens += clean(d.CacheWriteTokens)
		u.CacheReadTokens += clean(d.CacheReadTokens)
		out[d.Day] = u
	}
	return out
}

// PointsByDay is each day's points, rows for one day added up first.
func PointsByDay(days []DayUse, today int64) map[int64]float64 {
	merged := mergeDays(days, today)
	out := make(map[int64]float64, len(merged))
	for day, u := range merged {
		if p := PointsOf(u); p > 0 {
			out[day] = p
		}
	}
	return out
}

// ---------------------------------------------------------------- ladder

// Level is one rung of the lifetime ladder: lifetime points from From earn a scale between
// Scale[0] and Scale[1] (the town's households, core and districts).
type Level struct {
	Index int
	From  float64
	Scale [2]float64
}

// Levels are the twelve rungs (ag-town-18 onward), 0 to 1,000,000 lifetime points.
var Levels = []Level{
	{0, 0, [2]float64{8, 36}},
	{1, 150, [2]float64{36, 84}},
	{2, 1500, [2]float64{84, 160}},
	{3, 15000, [2]float64{160, 240}},
	{4, 30000, [2]float64{240, 900}},
	{5, 60000, [2]float64{900, 1800}},
	{6, 100000, [2]float64{1800, 3500}},
	{7, 160000, [2]float64{3500, 7000}},
	{8, 250000, [2]float64{7000, 14000}},
	{9, 400000, [2]float64{14000, 28000}},
	{10, 650000, [2]float64{28000, 56000}},
	{11, 1000000, [2]float64{56000, 100000}},
}

// MaxScale caps the scale lifetime points can earn.
const MaxScale = 100000.0

// LevelOf is the level lifetime points stand at.
func LevelOf(points float64) Level {
	v := clean(points)
	found := Levels[0]
	for _, l := range Levels {
		if v >= l.From {
			found = l
		}
	}
	return found
}

// LevelProgress is how far through its level lifetime points are; the top level keeps counting past 1.
func LevelProgress(points float64) float64 {
	v := clean(points)
	l := LevelOf(v)
	top := l.From * 2
	if l.Index+1 < len(Levels) {
		top = Levels[l.Index+1].From
	}
	return math.Max(0, (v-l.From)/(top-l.From))
}

// ScaleFor is the scale lifetime points have earned (the engine's householdsFor).
func ScaleFor(points float64) float64 {
	v := clean(points)
	l := LevelOf(v)
	p := LevelProgress(v)
	if l.Index != len(Levels)-1 {
		p = math.Min(1, p)
	}
	return math.Min(MaxScale, math.Round(l.Scale[0]+(l.Scale[1]-l.Scale[0])*p))
}

// ---------------------------------------------------------------- momentum (the upkeep law)

// The momentum law (town/src/upkeep.ts): keeping a scale S costs U(S) = u·S^β points a day with
// β = 3/2, paid from a reserve the customer's own points fill (at most ReserveDays of the earned
// scale's cost). A day the reserve cannot pay is paid in scale: κ of it lapses for each point short,
// so with nothing coming in S(t) = S₀/(1 + ½κu√S₀·t)², a half-life of 2(√2−1)/(κu√S₀): big
// accounts cool fast, small ones slowly. Fed again, half the lapsed scale returns each day, as far
// as the reserve can carry for StockDays. On a steady I points a day the kept scale settles at
// S* = (I/u)^(1/β).
const (
	UpkeepPower         = 1.5
	FeedAnchorScale     = 200.0
	FeedAnchorDays      = 10.0
	HalfLifeAnchorScale = 18.0
	HalfLifeAnchorDays  = 30.0
	ReserveDays         = 120.0
	RecoveryShare       = 0.5
	StockDays           = 30.0
	SustainWindowDays   = 30
	ThrivingVitality    = 0.98
	CoolingVitality     = 0.85
	LapsingVitality     = 0.4
	DormantBelowScale   = 1.0
	RisingShare         = 0.01
)

var (
	// FeedAnchorPoints preserves the original feeding cost while heavier use is rewarded linearly.
	FeedAnchorPoints = 6 + 20*math.Ln2
	// UpkeepPerScale is u: points a day to keep a scale of one.
	UpkeepPerScale = FeedAnchorPoints / FeedAnchorDays / math.Pow(FeedAnchorScale, UpkeepPower)
	// ScaleLostPerUnpaidPoint is κ.
	ScaleLostPerUnpaidPoint = (2 * (math.Sqrt2 - 1)) / (UpkeepPerScale * math.Sqrt(HalfLifeAnchorScale) * HalfLifeAnchorDays)
)

// Conditions, from the share of the earned scale still kept. The town called them thriving,
// recovering, hungry, famine, ruined and abandoned; the thresholds are unchanged.
const (
	ConditionThriving   = "thriving"
	ConditionRecovering = "recovering"
	ConditionCooling    = "cooling"
	ConditionLapsing    = "lapsing"
	ConditionLapsed     = "lapsed"
	ConditionDormant    = "dormant"
)

// UpkeepFor is U(S): points a day to keep a scale.
func UpkeepFor(scale float64) float64 {
	return UpkeepPerScale * math.Pow(math.Max(0, scale), UpkeepPower)
}

// SustainableScale is S*: the scale an income of pointsPerDay keeps once settled.
func SustainableScale(pointsPerDay float64) float64 {
	return math.Pow(math.Max(0, pointsPerDay)/UpkeepPerScale, 1/UpkeepPower)
}

// HalfLifeDays is how long an unfed scale takes to halve.
func HalfLifeDays(scale float64) float64 {
	return (2 * (math.Sqrt2 - 1)) / (ScaleLostPerUnpaidPoint * UpkeepPerScale * math.Sqrt(math.Max(1e-9, scale)))
}

// KeptCap is the whole scale standing for a kept scale (none once dormant).
func KeptCap(kept float64) int {
	if kept < DormantBelowScale {
		return 0
	}
	return int(math.Round(kept))
}

// ConditionFor names the condition: fed, whole (thriving), regaining (recovering) or held below
// what was earned (cooling); unfed, cooling, lapsing or lapsed by the share kept.
func ConditionFor(started, fed, rising bool, vitality, kept float64) string {
	switch {
	case !started:
		return ConditionThriving
	case kept < DormantBelowScale:
		return ConditionDormant
	case fed && vitality >= ThrivingVitality:
		return ConditionThriving
	case fed && rising:
		return ConditionRecovering
	case fed:
		return ConditionCooling
	case vitality >= CoolingVitality:
		return ConditionCooling
	case vitality >= LapsingVitality:
		return ConditionLapsing
	default:
		return ConditionLapsed
	}
}

// Momentum is the momentum law's state on a day.
type Momentum struct {
	// Started: the customer has used AG (nothing is charged before the first day of use).
	Started bool `json:"started"`
	// Fed: the day's upkeep is paid from the reserve and the day's points.
	Fed bool `json:"fed"`
	// Rising: fed and regaining scale.
	Rising bool `json:"rising"`
	// Points are lifetime points; Today the day's points so far.
	Points float64 `json:"points"`
	Today  float64 `json:"today"`
	// Earned is the scale lifetime points earned; Kept the scale still kept; Vitality = Kept ÷ Earned.
	Earned   float64 `json:"earned"`
	Kept     float64 `json:"kept"`
	Vitality float64 `json:"vitality"`
	// Reserve is the points in store (the town's granary); ReserveCap its most.
	Reserve    float64 `json:"reserve"`
	ReserveCap float64 `json:"reserve_cap"`
	// Upkeep is U(Kept).
	Upkeep float64 `json:"upkeep"`
	// RanOut is the day the reserve ran empty (-1 while fed).
	RanOut int64 `json:"ran_out"`
	// Sustainable is the scale the last SustainWindowDays of points keep, settled.
	Sustainable float64 `json:"sustainable"`
	Condition   string  `json:"condition"`
}

// Maintain runs the momentum law over a customer's points by day, from their first day of use to
// `today` (the day under way is not closed: a fed day shows its regrowth at once, an unfed one
// loses scale only when it closes).
func Maintain(points map[int64]float64, today int64) Momentum {
	return maintain(points, today, nil)
}

// maintain is Maintain line for line (the engine's `maintain`); observe, when given, sees the state
// at the close of each day before today.
func maintain(points map[int64]float64, today int64, observe func(day int64, m Momentum)) Momentum {
	lifetime := 0.0
	first, started := int64(0), false
	for day, p := range points {
		if day > today {
			continue
		}
		lifetime += clean(p)
		if p > 0 && (!started || day < first) {
			first, started = day, true
		}
	}
	if !started {
		earned := ScaleFor(0)
		return Momentum{Fed: true, Earned: earned, Kept: earned, Vitality: 1, RanOut: -1,
			ReserveCap: ReserveDays * UpkeepFor(earned), Upkeep: UpkeepFor(earned), Condition: ConditionThriving}
	}
	var (
		sum, lost, reserve, earned, kept, shown float64
		fed, rising                             = true, false
		ranOut                                  = int64(-1)
	)
	for day := first; day <= today; day++ {
		p := clean(points[day])
		sum += p
		earned = ScaleFor(sum)
		kept = math.Max(0, earned-lost)
		upkeep := UpkeepFor(kept)
		store := reserve + p
		if store >= upkeep-1e-9 {
			reserve = math.Min(math.Max(0, store-upkeep), ReserveDays*UpkeepFor(earned))
			next := earned - lost*(1-RecoveryShare)
			if next > kept {
				afford := math.Pow(reserve/(StockDays*UpkeepPerScale), 1/UpkeepPower)
				next = math.Max(kept, math.Min(next, afford))
			}
			rising = next-kept >= RisingShare*earned
			lost = math.Max(0, earned-next)
			kept = next
			fed = true
			ranOut = -1
			shown = reserve
			if observe != nil && day < today {
				observe(day, closedDay(sum, p, earned, kept, reserve, fed, rising, ranOut))
			}
			continue
		}
		fed, rising = false, false
		if ranOut < 0 {
			ranOut = day
		}
		shown = store
		if day == today {
			break
		}
		lost = math.Min(earned, lost+ScaleLostPerUnpaidPoint*(upkeep-store))
		reserve = 0
		if observe != nil {
			observe(day, closedDay(sum, p, earned, math.Max(0, earned-lost), 0, fed, rising, ranOut))
		}
	}
	window := 0.0
	for day := today - int64(SustainWindowDays) + 1; day <= today; day++ {
		window += clean(points[day])
	}
	vitality := 1.0
	if earned > 0 {
		vitality = math.Min(1, kept/earned)
	}
	return Momentum{
		Started: true, Fed: fed, Rising: rising, Points: lifetime, Today: clean(points[today]),
		Earned: earned, Kept: kept, Vitality: vitality, Reserve: shown,
		ReserveCap: ReserveDays * UpkeepFor(earned), Upkeep: UpkeepFor(kept), RanOut: ranOut,
		Sustainable: SustainableScale(window / float64(SustainWindowDays)),
		Condition:   ConditionFor(true, fed, rising, vitality, kept),
	}
}

// closedDay is the state at a day's close, for the per-day history the hazard model reads.
func closedDay(sum, today, earned, kept, reserve float64, fed, rising bool, ranOut int64) Momentum {
	vitality := 1.0
	if earned > 0 {
		vitality = math.Min(1, kept/earned)
	}
	return Momentum{Started: true, Fed: fed, Rising: rising, Points: sum, Today: today, Earned: earned, Kept: kept,
		Vitality: vitality, Reserve: reserve, ReserveCap: ReserveDays * UpkeepFor(earned), Upkeep: UpkeepFor(kept),
		RanOut: ranOut, Condition: ConditionFor(true, fed, rising, vitality, kept)}
}

// ---------------------------------------------------------------- continuity

// Continuity rules (town/src/engagement.ts): contribution is points beyond the presence grant; a
// week qualifies at WeekPoints of contribution; commitment counts the CommitmentWeeks marks reached
// by qualifying weeks spread over enough of the calendar.
const (
	WeekPoints  = 560.0
	RecentWeeks = 12
	VolumeDays  = 30
)

// CommitmentWeeks are the qualifying-week counts commitment is scored against (0–4).
var CommitmentWeeks = []int{2, 4, 8, 12}

// Engagement measures real work, never logins or request counts.
type Engagement struct {
	Contribution30  float64 `json:"contribution_30d"`
	QualifyingWeeks int     `json:"qualifying_weeks"`
	LifetimeWeeks   int     `json:"lifetime_weeks"`
	Commitment      int     `json:"commitment"`
	TenureDays      int     `json:"tenure_days"`
}

// EngagementOf measures a customer's continuity up to `today`. Rows for one day are combined.
func EngagementOf(days []DayUse, today int64) Engagement {
	merged := mergeDays(days, today)
	type weekUse struct {
		points      float64
		first, last int64
	}
	weeks := map[int64]*weekUse{}
	currentWeek := floorDiv(today+3, 7) // weeks start on Monday in Shanghai day numbers
	out := Engagement{}
	for day, u := range merged {
		points := PointsOf(u)
		contribution := math.Max(0, points-ActiveDayPoints)
		if day > today-int64(VolumeDays) {
			out.Contribution30 += contribution
		}
		if contribution <= 0 {
			continue
		}
		week := floorDiv(day+3, 7)
		row := weeks[week]
		if row == nil {
			row = &weekUse{first: day, last: day}
			weeks[week] = row
		}
		row.points += contribution
		row.first = min(row.first, day)
		row.last = max(row.last, day)
	}
	first, last := today+1, today
	qualified := 0
	for week, row := range weeks {
		if row.points+1e-9 < WeekPoints {
			continue
		}
		qualified++
		if week > currentWeek-int64(RecentWeeks) {
			out.QualifyingWeeks++
		}
		if qualified == 1 {
			first, last = row.first, row.last
		} else {
			first, last = min(first, row.first), max(last, row.last)
		}
	}
	out.LifetimeWeeks = qualified
	if qualified > 0 {
		out.TenureDays = int(today - first + 1)
	}
	span := last - first + 1
	for _, count := range CommitmentWeeks {
		if qualified >= count && span >= int64((count-1)*7+1) {
			out.Commitment++
		}
	}
	return out
}

func floorDiv(a, b int64) int64 {
	q := a / b
	if (a%b != 0) && ((a < 0) != (b < 0)) {
		q--
	}
	return q
}
