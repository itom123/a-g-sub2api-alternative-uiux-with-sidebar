// Package engagement measures how each customer uses AG and forecasts what they do next: whether they
// come back, what they spend, when they top up (activity.go, topup.go, sampler.go, forecast.go), what
// state they are in (state.go) and who they are (profile.go). See docs/fork/ENGAGEMENT-PROPENSITY.md.
//
// This file keeps the descriptive arithmetic of the retired Usage Town (用量小镇) internal beta,
// taken offline on 10 December 2026 (docs/fork/USAGE-TOWN-SUNSET.md) and still checked against the
// engine's frozen answers (testdata/kept_math_golden.json):
//
//   - 工分 (points): 6 for a day of any use plus linear shares of spend and weighted token work;
//   - the ladder: lifetime points to a level (0–11);
//   - continuity: qualifying weeks, commitment (0–4) and tenure.
//
// They say what a customer has done so far and nothing about now. The game's upkeep law, which did
// claim to (a store of points kept a customer "thriving" for up to 120 days), was removed on 26
// December 2026: it read every customer as thriving.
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

// Level is one rung of the lifetime ladder, reached at From lifetime points.
type Level struct {
	Index int
	From  float64
}

// Levels are the twelve rungs (ag-town-18 onward), 0 to 1,000,000 lifetime points.
var Levels = []Level{
	{0, 0},
	{1, 150},
	{2, 1500},
	{3, 15000},
	{4, 30000},
	{5, 60000},
	{6, 100000},
	{7, 160000},
	{8, 250000},
	{9, 400000},
	{10, 650000},
	{11, 1000000},
}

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
