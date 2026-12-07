package town

import (
	"encoding/json"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestEngagementMatchesTypeScript(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	require.NotEmpty(t, l.EngagementSamples)
	for _, sample := range l.EngagementSamples {
		uses := []DayUse{}
		for _, row := range sample.Ledger {
			u := row.Use
			u.Date = dayStart(row.Day)
			uses = append(uses, u)
		}
		got := l.EngagementOf(uses, dayStart(sample.Day))
		require.InDelta(t, sample.Expected.Contribution30, got.Contribution30, 1e-7)
		require.Equal(t, sample.Expected.QualifyingWeeks, got.QualifyingWeeks)
		require.Equal(t, sample.Expected.LifetimeWeeks, got.LifetimeWeeks)
		require.Equal(t, sample.Expected.Commitment, got.Commitment)
		require.Equal(t, sample.Expected.TenureDays, got.TenureDays)
	}
}

func TestProsperityNeedsBothSustainedVolumeAndCompletedProduction(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	activity := Engagement{Contribution30: 8000, QualifyingWeeks: 6, LifetimeWeeks: 6, Commitment: 2, TenureDays: 42}
	up := Upkept{Started: true, Fed: true, Vitality: 1, Kept: 200}
	dev := developmentFor(25_000, 2)
	working := 28
	base := Summary{Homes: 200, Residents: 700, Kinds: map[string]int{"farm": 20, "mill": 8, "smithy": 4}, Problems: 4, Development: &dev, ProductiveWorkplaces: &working}
	view := func(a Engagement, s Summary, caught bool) *ProsperityView {
		raw, err := json.Marshal(s)
		require.NoError(t, err)
		return l.prosperity(a, up, raw, caught)
	}
	require.Equal(t, "prosperous", view(activity, base, true).Stage)
	for _, change := range []func(*Engagement, *Summary){
		func(a *Engagement, _ *Summary) { a.Contribution30 = 2 },
		func(a *Engagement, _ *Summary) { a.QualifyingWeeks = 1; a.TenureDays = 1 },
		func(_ *Engagement, s *Summary) { s.Homes = 9 },
		func(_ *Engagement, s *Summary) { s.Residents = 1 },
		func(_ *Engagement, s *Summary) { s.Kinds = map[string]int{"chapel": 100} },
		func(_ *Engagement, s *Summary) { n := 3; s.ProductiveWorkplaces = &n },
		func(_ *Engagement, s *Summary) { s.ProductiveWorkplaces = nil },
		func(_ *Engagement, s *Summary) { s.Development = nil },
	} {
		a, s := activity, base
		change(&a, &s)
		require.NotEqual(t, "prosperous", view(a, s, true).Stage)
	}
	require.NotEqual(t, "prosperous", view(activity, base, false).Stage)
	activity.Contribution30 = l.Engagement.ProsperousVolume - 1e-10
	require.Equal(t, "prosperous", view(activity, base, true).Stage, "floating-point dust at the exact usage threshold is not missing work")
	up.Kept = 169
	base.Homes = 160
	require.NotEqual(t, "prosperous", view(activity, base, true).Stage, "160/169 is below 95%; rounding must not grant completion")
	up.Started = false
	require.NotEqual(t, "prosperous", view(activity, base, true).Stage)
}

func TestEarnedFacilitiesTriggerEngineWithoutExtraHomesOrMinutes(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	dev := developmentFor(30_000, 0)
	raw, err := json.Marshal(Summary{Homes: 240, Development: &dev})
	require.NoError(t, err)
	s := &Service{ladder: l}
	st := &state{town: &TownRow{SaveGz: []byte{1}, CaughtUp: true, EngineVersion: l.EngineVersion, Tier: 3, GrowthMinutes: 180, Summary: raw}, up: Upkept{Points: 30_000}, activity: Engagement{Commitment: 1}}
	require.True(t, s.needsEngine(st))
	view := growthView(l, 30_000, raw, 1)
	require.Equal(t, dev.Power, view.Power, "API must show saved/rendered level, not an unbuilt entitlement")
	require.True(t, view.UpgradesPending)
}
