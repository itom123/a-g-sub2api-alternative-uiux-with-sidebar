package town

import (
	"fmt"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// The Go copy of the ladder and of the law of upkeep must agree with the engine's own, sample by
// sample (the engine publishes them in describe.json).
func TestLadderMatchesEngine(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	require.NotEmpty(t, l.EngineVersion)
	require.Equal(t, saveWriterVersion, l.SaveWriterVersion, "Go and the embedded simulator must enforce the same writer protocol")
	require.Len(t, l.Tiers, 12, "twelve levels from 聚落 to 终极城景 (owner, 8 December 2026)")
	require.NotEmpty(t, l.Samples)
	for _, s := range l.Samples {
		require.Equal(t, s.Tier, l.TierOf(s.Points).Index, "tier at %v points", s.Points)
		require.InDelta(t, s.Progress, l.Progress(s.Points), 1e-9, "progress at %v points", s.Points)
		require.InDelta(t, s.Minutes, l.MinutesFor(s.Points), 1e-9, "minutes at %v points", s.Points)
		require.Equal(t, s.Homes, l.HomesFor(s.Points), "homes at %v points", s.Points)
		require.Equal(t, s.Households, l.HouseholdsFor(s.Points), "households at %v points", s.Points)
	}
	require.NotEmpty(t, l.PointSamples)
	for _, s := range l.PointSamples {
		require.InDelta(t, s.Points, l.PointsOf(s.Use), 1e-9, "points for %s", s.Name)
	}
	require.Nil(t, l.NextTier(1e9))
	require.Equal(t, 1, l.NextTier(10).Index)
	require.Equal(t, 0, l.TierOf(math.NaN()).Index)
}

func TestUpkeepMatchesEngine(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	require.Positive(t, l.Upkeep.PerHome)
	require.NotEmpty(t, l.UpkeepSamples)
	for _, s := range l.UpkeepSamples {
		require.InDelta(t, s.Upkeep, l.UpkeepFor(s.Homes), 1e-12, "upkeep of %v homes", s.Homes)
		require.Equal(t, s.Cap, l.KeptCap(s.Homes), "homes standing for %v kept", s.Homes)
	}
	for _, s := range l.IncomeSamples {
		require.InDelta(t, s.Homes, l.SustainableHomes(s.Points), 1e-9, "homes %v points a day keep", s.Points)
	}
	for _, s := range l.ConditionSamples {
		require.Equal(t, s.Condition, l.ConditionFor(s.Started, s.Fed, s.Rising, s.Vitality, s.Kept), "%+v", s)
	}
	require.NotEmpty(t, l.LedgerSamples)
	for _, sample := range l.LedgerSamples {
		rows := map[int64]ledgerRow{}
		for _, d := range sample.Ledger {
			r := rows[d.Day]
			r.points += d.Points
			r.aid += d.Aid
			r.spent += d.Spent
			rows[d.Day] = r
		}
		for _, want := range sample.Answers {
			got := l.maintainDays(rows, want.Day)
			if sample.CapacityFrom != nil {
				got = l.maintainDaysFrom(rows, want.Day, *sample.CapacityFrom)
			}
			at := fmt.Sprintf("%s, day %d", sample.Name, want.Day)
			require.Equal(t, want.Started, got.Started, at)
			require.Equal(t, want.Fed, got.Fed, at)
			require.Equal(t, want.Rising, got.Rising, at)
			require.Equal(t, want.Condition, got.Condition, at)
			for name, pair := range map[string][2]float64{
				"points": {want.Points, got.Points}, "today": {want.Today, got.Today},
				"earned": {want.Earned, got.Earned}, "kept": {want.Kept, got.Kept}, "vitality": {want.Vitality, got.Vitality},
				"granary": {want.Granary, got.Granary}, "granaryCap": {want.GranaryCap, got.GranaryCap}, "upkeep": {want.Upkeep, got.Upkeep},
				"sustainable": {want.Sustainable, got.Sustainable}, "aid": {want.Aid, got.Aid},
				"purse": {want.Purse, got.Purse}, "spent30": {want.Spent30, got.Spent30},
			} {
				require.InDelta(t, pair[0], pair[1], 1e-6, "%s: %s", at, name)
			}
			if want.RanOut == nil {
				require.True(t, got.Fed || !got.Started, at)
			} else {
				require.Equal(t, *want.RanOut, got.ranOut, at)
			}
		}
	}
}

// Days are Asia/Shanghai calendar days: a request at 23:30 there counts for that day, and the
// granary runs out at that city's midnight. Rows for the same day count as one day's use.
func TestMaintainCountsShanghaiDays(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	day := func(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, shanghai) }
	used := []DayUse{{Date: day(2026, 12, 1), Requests: 1}}
	first := l.Maintain(used, nil, nil, day(2026, 12, 1).Add(23*time.Hour+30*time.Minute))
	require.InDelta(t, l.Points.ActiveDay, first.Points, 1e-9, "a day of any use")
	require.InDelta(t, l.Points.ActiveDay, first.Today, 1e-9)
	// A day of free use fills a new hamlet's granary: 120 days of its upkeep.
	fed := l.Maintain(used, nil, nil, day(2026, 12, 1).AddDate(0, 0, 120).Add(23*time.Hour))
	require.True(t, fed.Fed)
	require.Equal(t, "thriving", fed.Condition)
	require.Zero(t, fed.Today)
	hungry := l.Maintain(used, nil, nil, day(2026, 12, 1).AddDate(0, 0, 121).Add(10*time.Minute))
	require.False(t, hungry.Fed)
	require.Equal(t, day(2026, 12, 1).AddDate(0, 0, 121), hungry.RanOut)
	require.Equal(t, "hungry", hungry.Condition)
	// Neighbours' grain that day feeds it again.
	helped := l.Maintain(used, []DayAid{{Date: day(2026, 12, 1).AddDate(0, 0, 121), Points: 1}}, nil, day(2026, 12, 1).AddDate(0, 0, 121).Add(10*time.Minute))
	require.True(t, helped.Fed)
	require.InDelta(t, 1, helped.Aid, 1e-9)
	// Two rows for one day are one day's use (points are not added row by row).
	split := []DayUse{{Date: day(2026, 12, 1), Requests: 1, CNY: 15, InputTokens: 2_500_000}, {Date: day(2026, 12, 1), Requests: 1, InputTokens: 2_500_000}}
	whole := []DayUse{{Date: day(2026, 12, 1), Requests: 2, CNY: 15, InputTokens: 5_000_000}}
	require.InDelta(t, l.Maintain(whole, nil, nil, day(2026, 12, 2)).Points, l.Maintain(split, nil, nil, day(2026, 12, 2)).Points, 1e-9)
	never := l.Maintain(nil, nil, nil, day(2026, 12, 8))
	require.False(t, never.Started)
	require.Equal(t, "thriving", never.Condition)
}

func TestProvisionsView(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	day := func(d int) time.Time { return time.Date(2026, 12, d, 0, 0, 0, 0, shanghai) }
	never := provisionsOf(l.Maintain(nil, nil, nil, day(5)), day(5))
	require.Nil(t, never.Until, "nothing to show before any use")
	require.Equal(t, 1.0, never.Vitality)
	require.Zero(t, never.Granary)

	// A typical day on the 1st: a full granary, 120 days of upkeep, counted from the day after today.
	used := []DayUse{{Date: day(1), Requests: 30, CNY: l.Points.ReferenceCNY, InputTokens: l.Points.ReferenceWork}}
	now := day(1).Add(12 * time.Hour)
	fed := provisionsOf(l.Maintain(used, nil, nil, now), now)
	require.NotNil(t, fed.Until)
	require.InDelta(t, 120.5, fed.DaysLeft, 0.01)
	require.InDelta(t, fed.GranaryCap, fed.Granary, 1e-3)
	require.Positive(t, fed.UpkeepPerDay)
	require.Equal(t, 1.0, fed.Vitality)
	require.Greater(t, fed.SustainableShare, 1.0, "a day of use in a month keeps more than a new town has")
	require.Zero(t, fed.FamineDays)

	// Ten and a half days after it ran out.
	later := day(1).AddDate(0, 0, 131).Add(12 * time.Hour)
	starving := provisionsOf(l.Maintain(used, nil, nil, later), later)
	require.NotNil(t, starving.Until)
	require.True(t, starving.Until.Before(later))
	require.InDelta(t, 10.5, starving.FamineDays, 0.01)
	require.Zero(t, starving.DaysLeft)
	require.Less(t, starving.Vitality, 1.0)
	require.Zero(t, starving.SustainableShare, "no use for months")
}

func TestConditionChangesWriteTheJournal(t *testing.T) {
	at := time.Date(2026, 12, 5, 9, 0, 0, 0, shanghai)
	kinds := func(events []Event) []string {
		out := []string{}
		for _, e := range events {
			out = append(out, e.Kind)
		}
		return out
	}
	require.Equal(t, []string{"famineBegan"}, kinds(changes("thriving", "hungry", false, true, at)))
	require.Equal(t, []string{"famineBegan"}, kinds(changes("founding", "famine", false, true, at)), "founded in hunger")
	require.Equal(t, []string{}, kinds(changes("famine", "ruined", true, true, at)))
	require.Equal(t, []string{"abandoned"}, kinds(changes("ruined", "abandoned", true, true, at)))
	require.Equal(t, []string{}, kinds(changes("ruined", "recovering", true, false, at)))
	require.Equal(t, []string{"recovered"}, kinds(changes("recovering", "thriving", false, false, at)))
	require.Equal(t, []string{}, kinds(changes("founding", "thriving", false, false, at)))
}

func TestFreeStemsKeepNamesUnique(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	require.Len(t, l.Stems, 960)
	seen := map[string]bool{}
	for _, s := range l.Stems {
		require.False(t, seen[s], "stems are distinct")
		seen[s] = true
	}
	own := l.FreeStem(1234, nil)
	require.Equal(t, l.Stems[1234%960], own, "a seed's own stem when free")
	next := l.FreeStem(1234, map[string]bool{own: true})
	require.Equal(t, l.Stems[1235%960], next, "else the next free one")
	all := map[string]bool{}
	for _, s := range l.Stems {
		all[s] = true
	}
	require.Equal(t, l.Stems[1234%960]+"二", l.FreeStem(1234, all), "past the last stem, a numeral")
}
