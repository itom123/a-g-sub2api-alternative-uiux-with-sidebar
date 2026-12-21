package engagement

import (
	"encoding/json"
	"fmt"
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
	Upkeep struct {
		Power               float64 `json:"power"`
		PerHome             float64 `json:"perHome"`
		HomesPerUnpaidPoint float64 `json:"homesPerUnpaidPoint"`
		GranaryDays         float64 `json:"granaryDays"`
		RecoveryShare       float64 `json:"recoveryShare"`
		StockDays           float64 `json:"stockDays"`
		SustainWindowDays   int     `json:"sustainWindowDays"`
		ThrivingVitality    float64 `json:"thrivingVitality"`
		HungryVitality      float64 `json:"hungryVitality"`
		FamineVitality      float64 `json:"famineVitality"`
		AbandonedBelowHomes float64 `json:"abandonedBelowHomes"`
		RisingShare         float64 `json:"risingShare"`
	} `json:"upkeep"`
	Engagement struct {
		WeekPoints      float64 `json:"weekPoints"`
		RecentWeeks     int     `json:"recentWeeks"`
		VolumeDays      int     `json:"volumeDays"`
		CommitmentWeeks []int   `json:"commitmentWeeks"`
	} `json:"engagement"`
	Levels []struct {
		Index int        `json:"index"`
		From  float64    `json:"from"`
		Scale [2]float64 `json:"scale"`
	} `json:"levels"`
	MaxScale     float64 `json:"maxScale"`
	PointSamples []struct {
		Name   string  `json:"name"`
		Use    rawUse  `json:"use"`
		Points float64 `json:"points"`
	} `json:"pointSamples"`
	LevelSamples []struct {
		Points   float64 `json:"points"`
		Level    int     `json:"level"`
		Progress float64 `json:"progress"`
		Scale    float64 `json:"scale"`
	} `json:"levelSamples"`
	UpkeepSamples []struct {
		Homes        float64 `json:"homes"`
		Upkeep       float64 `json:"upkeep"`
		HalfLifeDays float64 `json:"halfLifeDays"`
		Cap          int     `json:"cap"`
	} `json:"upkeepSamples"`
	IncomeSamples []struct {
		Points float64 `json:"points"`
		Homes  float64 `json:"homes"`
	} `json:"incomeSamples"`
	ConditionSamples []struct {
		Started   bool    `json:"started"`
		Fed       bool    `json:"fed"`
		Rising    bool    `json:"rising"`
		Vitality  float64 `json:"vitality"`
		Kept      float64 `json:"kept"`
		Condition string  `json:"condition"`
	} `json:"conditionSamples"`
	LedgerSamples []struct {
		Name   string `json:"name"`
		Ledger []struct {
			Day    int64   `json:"day"`
			Points float64 `json:"points"`
		} `json:"ledger"`
		Answers []struct {
			Day         int64   `json:"day"`
			Started     bool    `json:"started"`
			Fed         bool    `json:"fed"`
			Rising      bool    `json:"rising"`
			Points      float64 `json:"points"`
			Today       float64 `json:"today"`
			Earned      float64 `json:"earned"`
			Kept        float64 `json:"kept"`
			Vitality    float64 `json:"vitality"`
			Granary     float64 `json:"granary"`
			GranaryCap  float64 `json:"granaryCap"`
			Upkeep      float64 `json:"upkeep"`
			RanOut      *int64  `json:"ranOut"`
			Sustainable float64 `json:"sustainable"`
			Condition   string  `json:"condition"`
		} `json:"answers"`
	} `json:"ledgerSamples"`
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
	require.Equal(t, g.Upkeep.Power, UpkeepPower)
	require.InDelta(t, g.Upkeep.PerHome, UpkeepPerScale, 1e-15)
	require.InDelta(t, g.Upkeep.HomesPerUnpaidPoint, ScaleLostPerUnpaidPoint, 1e-9)
	require.Equal(t, g.Upkeep.GranaryDays, ReserveDays)
	require.Equal(t, g.Upkeep.RecoveryShare, RecoveryShare)
	require.Equal(t, g.Upkeep.StockDays, StockDays)
	require.Equal(t, g.Upkeep.SustainWindowDays, SustainWindowDays)
	require.Equal(t, g.Upkeep.ThrivingVitality, ThrivingVitality)
	require.Equal(t, g.Upkeep.HungryVitality, CoolingVitality)
	require.Equal(t, g.Upkeep.FamineVitality, LapsingVitality)
	require.Equal(t, g.Upkeep.AbandonedBelowHomes, DormantBelowScale)
	require.Equal(t, g.Upkeep.RisingShare, RisingShare)
	require.Equal(t, g.Engagement.WeekPoints, WeekPoints)
	require.Equal(t, g.Engagement.RecentWeeks, RecentWeeks)
	require.Equal(t, g.Engagement.VolumeDays, VolumeDays)
	require.Equal(t, g.Engagement.CommitmentWeeks, CommitmentWeeks)
	require.Len(t, Levels, len(g.Levels))
	for i, l := range g.Levels {
		require.Equal(t, l.Index, Levels[i].Index)
		require.Equal(t, l.From, Levels[i].From)
		require.Equal(t, l.Scale, Levels[i].Scale)
	}
	require.Equal(t, g.MaxScale, MaxScale)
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
		require.Equal(t, s.Scale, ScaleFor(s.Points), "scale at %v points", s.Points)
	}
	require.Equal(t, 0, LevelOf(math.NaN()).Index)
}

func TestMomentumLawMatchesTheEngine(t *testing.T) {
	g := loadGolden(t)
	for _, s := range g.UpkeepSamples {
		require.InDelta(t, s.Upkeep, UpkeepFor(s.Homes), 1e-12, "upkeep of %v", s.Homes)
		require.InDelta(t, s.HalfLifeDays, HalfLifeDays(s.Homes), 1e-6*math.Max(1, s.HalfLifeDays), "half-life of %v", s.Homes)
		require.Equal(t, s.Cap, KeptCap(s.Homes), "standing for %v", s.Homes)
	}
	for _, s := range g.IncomeSamples {
		require.InDelta(t, s.Homes, SustainableScale(s.Points), 1e-9, "scale %v points a day keep", s.Points)
	}
	for _, s := range g.ConditionSamples {
		require.Equal(t, s.Condition, ConditionFor(s.Started, s.Fed, s.Rising, s.Vitality, s.Kept), "%+v", s)
	}
	require.NotEmpty(t, g.LedgerSamples)
	for _, sample := range g.LedgerSamples {
		points := map[int64]float64{}
		for _, d := range sample.Ledger {
			points[d.Day] += d.Points
		}
		for _, want := range sample.Answers {
			got := Maintain(points, want.Day)
			at := fmt.Sprintf("%s, day %d", sample.Name, want.Day)
			require.Equal(t, want.Started, got.Started, at)
			require.Equal(t, want.Fed, got.Fed, at)
			require.Equal(t, want.Rising, got.Rising, at)
			require.Equal(t, want.Condition, got.Condition, at)
			for name, pair := range map[string][2]float64{
				"points": {want.Points, got.Points}, "today": {want.Today, got.Today},
				"earned": {want.Earned, got.Earned}, "kept": {want.Kept, got.Kept}, "vitality": {want.Vitality, got.Vitality},
				"reserve": {want.Granary, got.Reserve}, "reserveCap": {want.GranaryCap, got.ReserveCap}, "upkeep": {want.Upkeep, got.Upkeep},
				"sustainable": {want.Sustainable, got.Sustainable},
			} {
				require.InDelta(t, pair[0], pair[1], 1e-6, "%s: %s", at, name)
			}
			if want.RanOut == nil {
				require.True(t, got.Fed || !got.Started, at)
			} else {
				require.Equal(t, *want.RanOut, got.RanOut, at)
			}
		}
	}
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

// The per-day history the hazard model reads agrees with Maintain run to each day.
func TestMaintainHistoryAgreesDayByDay(t *testing.T) {
	points := map[int64]float64{0: 86, 1: 40, 5: 300, 40: 6, 90: 120}
	seen := map[int64]Momentum{}
	maintain(points, 120, func(day int64, m Momentum) { seen[day] = m })
	for day := int64(0); day < 120; day++ {
		m, ok := seen[day]
		require.True(t, ok, "day %d observed", day)
		closed := Maintain(points, day+1)
		// The next day opens from this close: lifetime points before it, and the same earned scale.
		require.InDelta(t, closed.Points-points[day+1], m.Points, 1e-9, "day %d", day)
		require.True(t, m.Vitality >= 0 && m.Vitality <= 1, "day %d", day)
	}
}
