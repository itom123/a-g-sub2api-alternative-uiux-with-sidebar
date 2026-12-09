package town

import (
	"math"
	"time"
)

// The town's unit and the law of upkeep, as the engine defines them (town/src/points.ts and
// town/src/upkeep.ts, checked against their samples in ladder_test.go). A customer earns points on
// each day of use: a small presence grant plus linear weighted-token and spend rewards. Lifetime points grow
// the town; points also fill its granary, and a town keeping S homes eats u·S^β of them a day. A day
// the granary cannot pay is paid in homes, so a big town falls fast and slows as it shrinks; fed
// again, it regains half of what it lost each day, as far as its granary can feed.

// PointsOf is what a day of use earns (0 for a day without use).
func (l Ladder) PointsOf(u DayUse) float64 {
	p := l.Points
	work := p.Weights.Input*clean(u.InputTokens) + p.Weights.Output*clean(u.OutputTokens) +
		p.Weights.CacheWrite*clean(u.CacheWriteTokens) + p.Weights.CacheRead*clean(u.CacheReadTokens)
	cny := clean(u.CNY)
	if clean(u.Requests) == 0 && cny == 0 && work == 0 {
		return 0
	}
	points := p.ActiveDay
	if p.ReferenceCNY > 0 {
		points += p.Spend * (cny / p.ReferenceCNY)
	}
	if p.ReferenceWork > 0 {
		points += p.Work * (work / p.ReferenceWork)
	}
	return points
}

// MinutesFor is the game minutes of building lifetime points have earned (the engine's minutesFor).
func (l Ladder) MinutesFor(points float64) float64 {
	v := clean(points)
	t := l.TierOf(v)
	p := l.Progress(v)
	if t.Index != len(l.Tiers)-1 {
		p = math.Min(1, p)
	}
	minutes := t.Minutes[0] + (t.Minutes[1]-t.Minutes[0])*p
	if l.MaxMinutes > 0 {
		minutes = math.Min(l.MaxMinutes, minutes)
	}
	return minutes
}

// HomesFor is the homes lifetime points have earned (the engine's homesFor).
func (l Ladder) HomesFor(points float64) float64 {
	v := clean(points)
	t := l.TierOf(v)
	p := l.Progress(v)
	if t.Index != len(l.Tiers)-1 {
		p = math.Min(1, p)
	}
	homes := math.Round(t.Homes[0] + (t.Homes[1]-t.Homes[0])*p)
	if l.MaxHomes > 0 {
		homes = math.Min(l.MaxHomes, homes)
	}
	return homes
}

// HouseholdsFor is the households lifetime points have earned, core and districts (the engine's
// householdsFor): the core's homes until the city is full, the districts' beyond.
func (l Ladder) HouseholdsFor(points float64) float64 {
	v := clean(points)
	t := l.TierOf(v)
	p := l.Progress(v)
	if t.Index != len(l.Tiers)-1 {
		p = math.Min(1, p)
	}
	households := math.Round(t.Households[0] + (t.Households[1]-t.Households[0])*p)
	if l.MaxHouseholds > 0 {
		households = math.Min(l.MaxHouseholds, households)
	}
	return households
}

// UpkeepFor is the points a day it costs to keep `homes` homes.
func (l Ladder) UpkeepFor(homes float64) float64 {
	return l.Upkeep.PerHome * math.Pow(math.Max(0, homes), l.Upkeep.Power)
}

// SustainableHomes is the homes an income of `pointsPerDay` keeps once the town has settled.
func (l Ladder) SustainableHomes(pointsPerDay float64) float64 {
	if l.Upkeep.PerHome <= 0 {
		return 0
	}
	return math.Pow(math.Max(0, pointsPerDay)/l.Upkeep.PerHome, 1/l.Upkeep.Power)
}

// KeptCap is the homes the engine keeps standing for `kept` homes kept up (none once abandoned).
func (l Ladder) KeptCap(kept float64) int {
	if kept < l.Upkeep.AbandonedBelowHomes {
		return 0
	}
	return int(math.Round(kept))
}

// ConditionFor names a town's condition from its upkeep: fed, whole, regaining homes, or held below
// what it earned (hungry); unfed, hungry, famine or ruined by the share of homes kept.
func (l Ladder) ConditionFor(started, fed, rising bool, vitality, kept float64) string {
	u := l.Upkeep
	switch {
	case !started:
		return "thriving"
	case kept < u.AbandonedBelowHomes:
		return "abandoned"
	case fed && vitality >= u.ThrivingVitality:
		return "thriving"
	case fed && rising:
		return "recovering"
	case fed:
		return "hungry"
	case vitality >= u.HungryVitality:
		return "hungry"
	case vitality >= u.FamineVitality:
		return "famine"
	default:
		return "ruined"
	}
}

// Upkept is a town's upkeep today (see Maintain).
type Upkept struct {
	// Started: the customer has used AG (no upkeep is charged before the first day of use).
	Started bool
	// Fed: today's upkeep is paid, from the granary and today's points so far.
	Fed bool
	// Rising: a fed town regaining homes today.
	Rising bool
	// Points: lifetime points (what grows the town).
	Points float64
	// Today: points earned today so far.
	Today float64
	// Earned: homes the lifetime points have earned.
	Earned float64
	// Kept: homes kept up (fractional).
	Kept float64
	// Vitality: Kept ÷ Earned.
	Vitality float64
	// Granary: points in store, after today's ration when fed, what there is when not.
	Granary float64
	// GranaryCap: the most the granary holds (days of the earned town's upkeep).
	GranaryCap float64
	// Upkeep: points a day at today's size.
	Upkeep float64
	// RanOut: the start of the day the granary ran empty (unfed only).
	RanOut time.Time
	// Sustainable: homes the last window's own points keep, settled.
	Sustainable float64
	// Aid: lifetime points of neighbours' grain.
	Aid float64
	// Purse: points in the town's public fund (公积金) for its official to spend.
	Purse float64
	// Spent30: points spent from the purse over the last window of days.
	Spent30   float64
	Condition string
}

// Hungry says whether the town's works should stand idle today.
func (u Upkept) Hungry() bool { return u.Started && !u.Fed }

// SustainableShare is the share of the earned town the last window's use keeps (may pass 1).
func (u Upkept) SustainableShare() float64 {
	if u.Earned <= 0 {
		return 0
	}
	return u.Sustainable / u.Earned
}

type ledgerRow struct {
	points float64
	aid    float64
	spent  float64
}

type upkeptDays struct {
	Upkept
	ranOut int64
}

// dayNumber is a moment's calendar day in Asia/Shanghai, as a whole number of days.
func dayNumber(t time.Time) int64 {
	y, m, d := t.In(shanghai).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC).Unix() / 86400
}

// dayStart is the start of a day number in Asia/Shanghai.
func dayStart(day int64) time.Time {
	t := time.Unix(day*86400, 0).UTC()
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, shanghai)
}

// Maintain runs the law of upkeep over a customer's ledger, their town's aid and what its official
// spent, from their first day of use to now (the day under way is not closed: a fed town shows
// today's regrowth at once; an unfed one loses homes when the day closes).
func (l Ladder) Maintain(days []DayUse, aid []DayAid, spent []DaySpent, now time.Time) Upkept {
	return l.MaintainFrom(days, aid, spent, now, math.MinInt64)
}

// MaintainFrom protects a saved town's historical upkeep; the larger capacity starts at adoption.
func (l Ladder) MaintainFrom(days []DayUse, aid []DayAid, spent []DaySpent, now time.Time, capacityFrom int64) Upkept {
	// A day's points come from its whole use, so rows for the same day are added up first.
	uses := map[int64]DayUse{}
	for _, d := range days {
		n := dayNumber(d.Date)
		u := uses[n]
		u.Requests += clean(d.Requests)
		u.CNY += clean(d.CNY)
		u.InputTokens += clean(d.InputTokens)
		u.OutputTokens += clean(d.OutputTokens)
		u.CacheWriteTokens += clean(d.CacheWriteTokens)
		u.CacheReadTokens += clean(d.CacheReadTokens)
		uses[n] = u
	}
	rows := map[int64]ledgerRow{}
	for n, u := range uses {
		rows[n] = ledgerRow{points: l.PointsOf(u)}
	}
	for _, a := range aid {
		n := dayNumber(a.Date)
		r := rows[n]
		r.aid += clean(a.Points)
		rows[n] = r
	}
	for _, sp := range spent {
		n := dayNumber(sp.Date)
		r := rows[n]
		r.spent += clean(sp.Points)
		rows[n] = r
	}
	out := l.maintainDaysFrom(rows, dayNumber(now), capacityFrom)
	if !out.Fed && out.Started {
		out.RanOut = dayStart(out.ranOut)
	}
	return out.Upkept
}

// maintainDays is Maintain on day numbers (the engine's `maintain`, line for line).
func (l Ladder) maintainDays(rows map[int64]ledgerRow, today int64) upkeptDays {
	return l.maintainDaysFrom(rows, today, math.MinInt64)
}

func (l Ladder) maintainDaysFrom(rows map[int64]ledgerRow, today, capacityFrom int64) upkeptDays {
	u := l.Upkeep
	aidTotal, lifetime := 0.0, 0.0
	first, started := int64(0), false
	for day, r := range rows {
		if day > today {
			continue
		}
		aidTotal += clean(r.aid)
		lifetime += clean(r.points)
		if r.points > 0 && (!started || day < first) {
			first, started = day, true
		}
	}
	if !started {
		earned := l.HouseholdsFor(0)
		return upkeptDays{Upkept: Upkept{Fed: true, Earned: earned, Kept: earned, Vitality: 1,
			GranaryCap: u.GranaryDays * l.UpkeepFor(earned), Upkeep: l.UpkeepFor(earned), Aid: aidTotal, Condition: "thriving"}}
	}
	var (
		sum, lost, granary, earned, kept, shown, purse float64
		fed, rising                                    = true, false
		ranOut                                         = int64(-1)
	)
	for day := first; day <= today; day++ {
		r := rows[day]
		sum += clean(r.points)
		// Households, core and districts: the higher the level, the more it takes to keep (owner, 9 December).
		earned = l.HouseholdsFor(sum)
		if day < capacityFrom {
			earned = math.Min(240, earned)
		}
		if day == capacityFrom && earned > 240 {
			// Preserve the lost share once; adoption alone must not revive an abandoned city.
			lost *= earned / 240
		}
		kept = math.Max(0, earned-lost)
		upkeep := l.UpkeepFor(kept)
		store := granary + clean(r.points) + clean(r.aid)
		if store >= upkeep-1e-9 {
			// What the full granary cannot hold goes to the purse.
			purse += math.Max(0, store-upkeep-u.GranaryDays*l.UpkeepFor(earned))
			purse = math.Max(0, purse-clean(r.spent))
			granary = math.Min(math.Max(0, store-upkeep), u.GranaryDays*l.UpkeepFor(earned))
			next := earned - lost*(1-u.RecoveryShare)
			if next > kept {
				afford := math.Pow(granary/(u.StockDays*u.PerHome), 1/u.Power)
				next = math.Max(kept, math.Min(next, afford))
			}
			rising = next-kept >= u.RisingShare*earned
			lost = math.Max(0, earned-next)
			kept = next
			fed = true
			ranOut = -1
			shown = granary
			continue
		}
		fed, rising = false, false
		if ranOut < 0 {
			ranOut = day
		}
		shown = store
		purse = math.Max(0, purse-clean(r.spent))
		if day == today {
			break
		}
		lost = math.Min(earned, lost+u.HomesPerUnpaidPoint*(upkeep-store))
		granary = 0
	}
	window, spent30 := 0.0, 0.0
	for day := today - int64(u.SustainWindowDays) + 1; day <= today; day++ {
		window += clean(rows[day].points)
		spent30 += clean(rows[day].spent)
	}
	vitality := 1.0
	if earned > 0 {
		vitality = math.Min(1, kept/earned)
	}
	days := float64(u.SustainWindowDays)
	if days <= 0 {
		days = 1
	}
	return upkeptDays{ranOut: ranOut, Upkept: Upkept{
		Started: true, Fed: fed, Rising: rising, Points: lifetime, Today: clean(rows[today].points),
		Earned: earned, Kept: kept, Vitality: vitality, Granary: shown,
		GranaryCap: u.GranaryDays * l.UpkeepFor(earned), Upkeep: l.UpkeepFor(kept),
		Sustainable: l.SustainableHomes(window / days), Aid: aidTotal, Purse: purse, Spent30: spent30,
		Condition: l.ConditionFor(true, fed, rising, vitality, kept),
	}}
}
