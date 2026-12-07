package town

import (
	"encoding/json"
	"math"
	"time"
)

// EngagementRules comes from the engine manifest. Presence gifts never qualify as contribution.
type EngagementRules struct {
	WeekPoints            float64 `json:"weekPoints"`
	RecentWeeks           int     `json:"recentWeeks"`
	VolumeDays            int     `json:"volumeDays"`
	CommitmentWeeks       []int   `json:"commitmentWeeks"`
	EstablishedVolume     float64 `json:"establishedVolume"`
	EstablishedWeeks      int     `json:"establishedWeeks"`
	EstablishedHomes      int     `json:"establishedHomes"`
	EstablishedWorkplaces int     `json:"establishedWorkplaces"`
	ProsperousVolume      float64 `json:"prosperousVolume"`
	ProsperousWeeks       int     `json:"prosperousWeeks"`
	ProsperousTenure      int     `json:"prosperousTenure"`
	ProsperousHomes       int     `json:"prosperousHomes"`
	ProsperousWorkplaces  int     `json:"prosperousWorkplaces"`
}

type Engagement struct {
	Contribution30  float64 `json:"contribution30"`
	QualifyingWeeks int     `json:"qualifyingWeeks"`
	LifetimeWeeks   int     `json:"lifetimeWeeks"`
	Commitment      int     `json:"commitment"`
	TenureDays      int     `json:"tenureDays"`
}

// EngagementOf measures real work, not logins or request counts. Duplicate daily rows are combined.
// Historical qualifying weeks grant permanent facilities; the prosperity label also needs recent work.
func (l Ladder) EngagementOf(days []DayUse, now time.Time) Engagement {
	rule, today := l.Engagement, dayNumber(now)
	uses := map[int64]DayUse{}
	for _, d := range days {
		day := dayNumber(d.Date)
		if day > today {
			continue
		}
		u := uses[day]
		u.Requests += clean(d.Requests)
		u.CNY += clean(d.CNY)
		u.InputTokens += clean(d.InputTokens)
		u.OutputTokens += clean(d.OutputTokens)
		u.CacheWriteTokens += clean(d.CacheWriteTokens)
		u.CacheReadTokens += clean(d.CacheReadTokens)
		uses[day] = u
	}
	type weekUse struct {
		points      float64
		first, last int64
	}
	weeks := map[int64]weekUse{}
	currentWeek := int64(math.Floor(float64(today+3) / 7))
	out := Engagement{}
	for day, u := range uses {
		points := l.PointsOf(u)
		contribution := math.Max(0, points-l.Points.ActiveDay)
		if day > today-int64(rule.VolumeDays) {
			out.Contribution30 += contribution
		}
		if contribution <= 0 {
			continue
		}
		week := int64(math.Floor(float64(day+3) / 7))
		row, exists := weeks[week]
		if !exists {
			row.first, row.last = day, day
		}
		row.points += contribution
		row.first = min(row.first, day)
		row.last = max(row.last, day)
		weeks[week] = row
	}
	first, last := today+1, today
	for week, row := range weeks {
		if row.points+1e-9 < rule.WeekPoints {
			continue
		}
		out.LifetimeWeeks++
		if week > currentWeek-int64(rule.RecentWeeks) {
			out.QualifyingWeeks++
		}
		first = min(first, row.first)
		if out.LifetimeWeeks == 1 {
			last = row.last
		} else {
			last = max(last, row.last)
		}
	}
	if out.LifetimeWeeks > 0 {
		out.TenureDays = int(today - first + 1)
	}
	span := last - first + 1
	for _, count := range rule.CommitmentWeeks {
		if out.LifetimeWeeks >= count && span >= int64((count-1)*7+1) {
			out.Commitment++
		}
	}
	return out
}

// Development mirrors developmentOf; all values describe actual rendered infrastructure in saves.
type Development struct {
	Points     float64 `json:"points"`
	Waterworks int     `json:"waterworks"`
	Power      int     `json:"power"`
	Industry   int     `json:"industry"`
	Protection float64 `json:"protection"`
	Commitment int     `json:"commitment"`
}

func developmentFor(points float64, commitment int) Development {
	level := func(threshold float64) int {
		if clean(points) < threshold {
			return 0
		}
		return 1 + int(math.Floor(math.Log2(points/threshold)))
	}
	c := max(0, min(4, commitment))
	w, p, i := level(150)+c, level(1500)+c, level(15000)+c
	return Development{Points: clean(points), Waterworks: w, Power: p, Industry: i, Commitment: c,
		Protection: math.Min(.7, float64(w)*.07+float64(p)*.04+float64(i)*.03)}
}

type ProsperityView struct {
	Engagement
	Stage                    string          `json:"stage"`
	Workplaces               *int            `json:"workplaces"`
	Checks                   map[string]bool `json:"checks"`
	RequiredContribution     float64         `json:"requiredContribution"`
	RequiredWeeks            int             `json:"requiredWeeks"`
	RequiredWeekContribution float64         `json:"requiredWeekContribution"`
	RequiredTenure           int             `json:"requiredTenure"`
	RequiredHomes            int             `json:"requiredHomes"`
	RequiredResidents        int             `json:"requiredResidents"`
	RequiredWorkplaces       int             `json:"requiredWorkplaces"`
}

func (l Ladder) prosperity(activity Engagement, up Upkept, raw json.RawMessage, caughtUp bool) *ProsperityView {
	var summary Summary
	_ = json.Unmarshal(raw, &summary)
	r := l.Engagement
	production := 0
	for _, kind := range []string{"farm", "mill", "bakery", "fishery", "smokehouse", "lumberjack", "forester", "sawmill", "quarry", "mine", "sheep", "weaver", "smithy", "carpenter"} {
		production += summary.Kinds[kind]
	}
	// Count actual functioning production sites, not civic/warehouse problem flags. Older summaries
	// show no verified operational count until the engine reconciles them.
	workplaces := 0
	if summary.ProductiveWorkplaces != nil {
		workplaces = min(production, max(0, *summary.ProductiveWorkplaces))
	}
	complete := caughtUp && float64(summary.Homes)+1e-9 >= up.Kept*.95
	healthy := up.Started && up.Fed && up.Vitality >= l.Upkeep.ThrivingVitality
	infra := summary.Development != nil && summary.Development.Waterworks >= 4 && summary.Development.Power >= 2 && summary.Development.Industry >= 1 && summary.Development.Commitment >= activity.Commitment
	checks := map[string]bool{
		"volume":         activity.Contribution30+1e-9 >= r.ProsperousVolume,
		"continuity":     activity.QualifyingWeeks >= r.ProsperousWeeks && activity.TenureDays >= r.ProsperousTenure,
		"construction":   complete && summary.Homes >= r.ProsperousHomes && summary.Residents >= 2*r.ProsperousHomes,
		"production":     workplaces >= r.ProsperousWorkplaces,
		"infrastructure": infra, "supply": healthy,
	}
	stage := "starting"
	if summary.Homes >= 36 {
		stage = "growing"
	}
	if complete && healthy && summary.Homes >= r.EstablishedHomes && summary.Residents >= 2*r.EstablishedHomes && workplaces >= r.EstablishedWorkplaces && activity.Contribution30+1e-9 >= r.EstablishedVolume && activity.QualifyingWeeks >= r.EstablishedWeeks {
		stage = "established"
	}
	all := true
	for _, met := range checks {
		all = all && met
	}
	if all {
		stage = "prosperous"
	}
	var verified *int
	if summary.ProductiveWorkplaces != nil {
		verified = &workplaces
	}
	return &ProsperityView{Engagement: activity, Stage: stage, Workplaces: verified, Checks: checks,
		RequiredContribution: r.ProsperousVolume, RequiredWeeks: r.ProsperousWeeks,
		RequiredWeekContribution: r.WeekPoints, RequiredTenure: r.ProsperousTenure,
		RequiredHomes: r.ProsperousHomes, RequiredResidents: 2 * r.ProsperousHomes, RequiredWorkplaces: r.ProsperousWorkplaces}
}
