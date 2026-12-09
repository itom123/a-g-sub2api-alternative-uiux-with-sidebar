package town

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func leaningSummary(fervour, alignment float64) Summary {
	return Summary{Ideology: &IdeologyView{Fervour: fervour, Alignment: alignment}}
}

func TestSeveredAndHostileNeedStrainHeatAndOppositeSides(t *testing.T) {
	red, conservative := leaningSummary(70, 60), leaningSummary(65, -40)
	require.True(t, severed(-55, red, conservative), "strained, hot, on opposite sides: no dealings")
	require.False(t, severed(-45, red, conservative), "not strained enough")
	require.False(t, severed(-55, red, leaningSummary(70, 20)), "the same side")
	require.False(t, severed(-55, red, leaningSummary(20, -40)), "one side calm")
	require.False(t, severed(-90, Summary{}, conservative), "an older summary has no leaning: no severance")
	require.True(t, hostile(-70, red, conservative), "badly strained, both hot, far apart: they may clash")
	require.False(t, hostile(-70, red, leaningSummary(65, 20)), "too close together to clash")
	require.False(t, hostile(-60, red, conservative), "not strained enough to clash")
}

func TestIdeologyDriftDrawsLikeMindsTogetherAndPushesOthersApart(t *testing.T) {
	require.InDelta(t, 2.0, ideologyDrift(leaningSummary(70, 50), leaningSummary(60, 50)), 0.3, "alike, hot: closer")
	require.Less(t, ideologyDrift(leaningSummary(80, 70), leaningSummary(80, -60)), -2.0, "far apart, hot: apart")
	require.Equal(t, -ideologyDriftMost, ideologyDrift(leaningSummary(100, 100), leaningSummary(100, -100)), "bounded")
	require.InDelta(t, 0, ideologyDrift(leaningSummary(0, 80), leaningSummary(0, -80)), 1e-9, "a quiet county changes nothing")
	require.Zero(t, ideologyDrift(Summary{}, leaningSummary(80, 10)), "an older summary changes nothing")
}

func TestRaidsAreTheSameForTheSameDayAndPairAndHitBothSides(t *testing.T) {
	a := RegionTown{UserID: 3, PublicID: "aaaa", Summary: leaningSummary(100, 80)}
	b := RegionTown{UserID: 9, PublicID: "bbbb", Summary: leaningSummary(90, -70)}
	clashes := 0
	for day := int64(20_000); day < 20_400; day++ {
		ra, rb, ok := raidsOn(day, a, b)
		ra2, rb2, ok2 := raidsOn(day, b, a)
		require.Equal(t, ok, ok2, "the pair's day, whichever side asks")
		if !ok {
			continue
		}
		clashes++
		require.Equal(t, ra, rb2, "a's raid is the same asked from either side")
		require.Equal(t, rb, ra2)
		require.Contains(t, ra.ID, "bbbb", "a raid names the town it came from")
		require.InDelta(t, 0.3+0.5*0.9, ra.Severity, 0.01, "as hard as the other side runs hot")
		require.InDelta(t, 0.3+0.5*1.0, rb.Severity, 0.01)
	}
	// 400 days at the hottest: about 0.12 × 0.95 of them.
	require.Greater(t, clashes, 20)
	require.Less(t, clashes, 80)
}

func TestInfluenceWeighsFriendsMoreAndSkipsTownsWithoutALeaning(t *testing.T) {
	ns := []RegionTown{
		{UserID: 1, Founded: true, Summary: leaningSummary(80, 80)},
		{UserID: 2, Founded: true, Summary: leaningSummary(20, -40)},
		{UserID: 3, Founded: true, Summary: Summary{}},
		{UserID: 4, Founded: false, Summary: leaningSummary(100, 100)},
	}
	score := map[int64]float64{1: 50, 2: -50}
	in := influenceOf(ns, func(n RegionTown) Relation { return Relation{Score: score[n.UserID]} })
	require.NotNil(t, in)
	require.Equal(t, 2, in.Links)
	// Weights: the friend 2, the strained one 0.2.
	require.InDelta(t, (80*2+(-40)*0.2)/2.2, in.Alignment, 0.01)
	require.InDelta(t, (80*2+20*0.2)/2.2, in.Fervour, 0.01)
	require.Nil(t, influenceOf(ns[2:], func(RegionTown) Relation { return Relation{} }), "nobody to be pulled by")
}

func TestIdeologyInputsGiveRaidsOnlyOnTheirDay(t *testing.T) {
	raw, err := json.Marshal(IdeologyInputs{Day: 100, Influence: &Influence{Alignment: 10, Fervour: 50, Links: 2}, Raids: []Raid{{ID: "100:x", Severity: 0.5}}})
	require.NoError(t, err)
	in, raids := ideologyInputs(raw, 100)
	require.Equal(t, 2, in.Links)
	require.Len(t, raids, 1)
	in, raids = ideologyInputs(raw, 101)
	require.NotNil(t, in, "the pull lasts until the next tick")
	require.Empty(t, raids, "yesterday's raids are over")
	in, raids = ideologyInputs(nil, 100)
	require.Nil(t, in)
	require.Nil(t, raids)
	in, raids = ideologyInputs(json.RawMessage(`{"day":"x"}`), 100)
	require.Nil(t, in)
	require.Nil(t, raids)
}

func TestCommandKindTakesTheCampaignOrders(t *testing.T) {
	for raw, want := range map[string]string{
		`{"respond":{"event":"20430:struggle","choice":"protect"}}`: "respond",
		`{"rehabilitate":true}`: "rehabilitate",
		`{"stance":"moderate"}`: "stance",
		`{"stance":null}`:       "stance",
	} {
		kind, _ := commandKind(json.RawMessage(raw))
		require.Equal(t, want, kind, raw)
	}
	kind, _ := commandKind(json.RawMessage(`{"respond":{},"stance":"moderate"}`))
	require.Empty(t, kind, "still exactly one order a command")
}

func TestRegionViewsCarryLeaningsRounded(t *testing.T) {
	require.Nil(t, leaningView(Summary{}))
	require.Equal(t, &LeaningView{Fervour: 65, Alignment: -40}, leaningView(leaningSummary(63.4, -41.2)))
}

func TestEventsOfGivesTheDaysKindsGravestFirstAtMostThree(t *testing.T) {
	var s Summary
	require.NoError(t, json.Unmarshal([]byte(`{"ideology":{"fervour":60,"alignment":10,"today":[{"kind":"posters"},{"kind":"rally"},{"kind":"fighting","pending":true},{"kind":"rally"},{"kind":"released"},{"kind":"parade"},{"kind":"struggle"}]}}`), &s))
	require.Equal(t, []string{"fighting", "struggle", "rally"}, eventsOf(s), "gravest first, three at most, the 牛棚's own lines left out")
	require.Nil(t, eventsOf(Summary{}))
}
