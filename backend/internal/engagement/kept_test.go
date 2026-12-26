package engagement

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// golden is the town engine's own answers, frozen when the beta was retired.
type golden struct {
	Points struct {
		ActiveDay     float64 `json:"activeDay"`
		Spend         float64 `json:"spend"`
		Work          float64 `json:"work"`
		ReferenceCNY  float64 `json:"referenceCny"`
		ReferenceWork float64 `json:"referenceWork"`
		TypicalDay    float64 `json:"typicalDay"`
	} `json:"points"`
	Engagement struct {
		WeekPoints      float64 `json:"weekPoints"`
		RecentWeeks     int     `json:"recentWeeks"`
		VolumeDays      int     `json:"volumeDays"`
		CommitmentWeeks []int   `json:"commitmentWeeks"`
	} `json:"engagement"`
	Levels []struct {
		Index int     `json:"index"`
		From  float64 `json:"from"`
	} `json:"levels"`
	PointSamples []struct {
		Name   string  `json:"name"`
		Use    rawUse  `json:"use"`
		Points float64 `json:"points"`
	} `json:"pointSamples"`
	LevelSamples []struct {
		Points   float64 `json:"points"`
		Level    int     `json:"level"`
		Progress float64 `json:"progress"`
	} `json:"levelSamples"`
	EngagementSamples []struct {
		Day    int64 `json:"day"`
		Ledger []struct {
			Day int64  `json:"day"`
			Use rawUse `json:"use"`
		} `json:"ledger"`
		Expected struct {
			Contribution30  float64 `json:"contribution30"`
			QualifyingWeeks int     `json:"qualifyingWeeks"`
			LifetimeWeeks   int     `json:"lifetimeWeeks"`
			Commitment      int     `json:"commitment"`
			TenureDays      int     `json:"tenureDays"`
		} `json:"expected"`
	} `json:"engagementSamples"`
}

type rawUse struct {
	Requests         float64 `json:"requests"`
	CNY              float64 `json:"cny"`
	InputTokens      float64 `json:"inputTokens"`
	OutputTokens     float64 `json:"outputTokens"`
	CacheWriteTokens float64 `json:"cacheWriteTokens"`
	CacheReadTokens  float64 `json:"cacheReadTokens"`
}

func (r rawUse) day(n int64) DayUse {
	return DayUse{Day: n, Requests: r.Requests, CNY: r.CNY, InputTokens: r.InputTokens, OutputTokens: r.OutputTokens,
		CacheWriteTokens: r.CacheWriteTokens, CacheReadTokens: r.CacheReadTokens}
}

func loadGolden(t *testing.T) golden {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata", "kept_math_golden.json"))
	require.NoError(t, err)
	var g golden
	require.NoError(t, json.Unmarshal(raw, &g))
	return g
}

// The constants are the engine's, unchanged.
func TestKeptConstantsAreTheEngines(t *testing.T) {
	g := loadGolden(t)
	require.Equal(t, g.Points.ActiveDay, ActiveDayPoints)
	require.Equal(t, g.Points.Spend, SpendPoints)
	require.Equal(t, g.Points.Work, WorkPoints)
	require.Equal(t, g.Points.ReferenceCNY, ReferenceCNY)
	require.Equal(t, g.Points.ReferenceWork, ReferenceWork)
	require.Equal(t, g.Points.TypicalDay, TypicalDayPoints)
	require.Equal(t, g.Engagement.WeekPoints, WeekPoints)
	require.Equal(t, g.Engagement.RecentWeeks, RecentWeeks)
	require.Equal(t, g.Engagement.VolumeDays, VolumeDays)
	require.Equal(t, g.Engagement.CommitmentWeeks, CommitmentWeeks)
	require.Len(t, Levels, len(g.Levels))
	for i, l := range g.Levels {
		require.Equal(t, l.Index, Levels[i].Index)
		require.Equal(t, l.From, Levels[i].From)
	}
}

func TestPointsAndLadderMatchTheEngine(t *testing.T) {
	g := loadGolden(t)
	require.NotEmpty(t, g.PointSamples)
	for _, s := range g.PointSamples {
		require.InDelta(t, s.Points, PointsOf(s.Use.day(0)), 1e-9, "points for %s", s.Name)
	}
	require.NotEmpty(t, g.LevelSamples)
	for _, s := range g.LevelSamples {
		require.Equal(t, s.Level, LevelOf(s.Points).Index, "level at %v points", s.Points)
		require.InDelta(t, s.Progress, LevelProgress(s.Points), 1e-9, "progress at %v points", s.Points)
	}
	require.Equal(t, 0, LevelOf(math.NaN()).Index)
}

func TestEngagementMatchesTheEngine(t *testing.T) {
	g := loadGolden(t)
	require.NotEmpty(t, g.EngagementSamples)
	for _, sample := range g.EngagementSamples {
		var days []DayUse
		for _, row := range sample.Ledger {
			days = append(days, row.Use.day(row.Day))
		}
		got := EngagementOf(days, sample.Day)
		require.InDelta(t, sample.Expected.Contribution30, got.Contribution30, 1e-7)
		require.Equal(t, sample.Expected.QualifyingWeeks, got.QualifyingWeeks)
		require.Equal(t, sample.Expected.LifetimeWeeks, got.LifetimeWeeks)
		require.Equal(t, sample.Expected.Commitment, got.Commitment)
		require.Equal(t, sample.Expected.TenureDays, got.TenureDays)
	}
}

// Days are Asia/Shanghai calendar days: a request at 23:30 there counts for that day.
func TestDaysAreShanghaiDays(t *testing.T) {
	at := time.Date(2026, 12, 1, 23, 30, 0, 0, shanghai)
	require.Equal(t, DayNumber(time.Date(2026, 12, 1, 0, 0, 0, 0, shanghai)), DayNumber(at))
	require.Equal(t, DayNumber(at)+1, DayNumber(at.Add(31*time.Minute)))
	require.True(t, DayStart(DayNumber(at)).Equal(time.Date(2026, 12, 1, 0, 0, 0, 0, shanghai)))
	// Two rows for one day are one day's use: points come from the whole day, not row by row.
	split := []DayUse{{Day: 10, Requests: 1, CNY: 15, InputTokens: 2_500_000}, {Day: 10, Requests: 1, InputTokens: 2_500_000}}
	whole := []DayUse{{Day: 10, Requests: 2, CNY: 15, InputTokens: 5_000_000}}
	require.InDelta(t, PointsByDay(whole, 10)[10], PointsByDay(split, 10)[10], 1e-9)
	require.Empty(t, PointsByDay(whole, 9), "days after today are not counted")
}
