package town

import (
	"encoding/json"
	"strings"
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
		require.Equal(t, day, ra.Day, "and is of its day")
		require.Equal(t, day, rb.Day)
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

func TestIdeologyInputsGiveRaidsOnTheirDayAndTheNext(t *testing.T) {
	raw, err := json.Marshal(IdeologyInputs{Day: 100, Influence: &Influence{Alignment: 10, Fervour: 50, Links: 2}, Raids: []Raid{{ID: "100:x", Severity: 0.5}, {ID: "99:y", Severity: 0.4, Day: 99}}})
	require.NoError(t, err)
	in, raids := ideologyInputs(raw, 100)
	require.Equal(t, 2, in.Links)
	require.Equal(t, []Raid{{ID: "100:x", Severity: 0.5, Day: 100}, {ID: "99:y", Severity: 0.4, Day: 99}}, raids, "a raid without its day is of its inputs' day")
	in, raids = ideologyInputs(raw, 101)
	require.NotNil(t, in, "the pull lasts until the next tick")
	require.Equal(t, []Raid{{ID: "100:x", Severity: 0.5, Day: 100}}, raids, "a raid written before midnight still reaches the town after it")
	_, raids = ideologyInputs(raw, 102)
	require.Empty(t, raids, "two days on it is over")
	long, err := json.Marshal(IdeologyInputs{Day: 100, Raids: []Raid{{ID: strings.Repeat("x", 81), Severity: 0.5}, {ID: "", Severity: 0.5}}})
	require.NoError(t, err)
	_, raids = ideologyInputs(long, 100)
	require.Empty(t, raids, "an id the engine cannot keep is never handed")
	in, raids = ideologyInputs(nil, 100)
	require.Nil(t, in)
	require.Nil(t, raids)
	in, raids = ideologyInputs(json.RawMessage(`{"day":"x"}`), 100)
	require.Nil(t, in)
	require.Nil(t, raids)
}

// The release review: a raid stored for an idle, settled town waited for the town's next hour or new usage, and one
// stored just before midnight was then dropped as yesterday's.
func TestARaidNotYetHandedSendsAnIdleTownToTheEngine(t *testing.T) {
	s, st := settledUsageState(t, 4000)
	st.town.Summary = mustOperationsJSON(t, s.now())
	require.False(t, s.needsEngine(st), "control: a settled idle town")
	today := s.today()
	stored := func(in IdeologyInputs) json.RawMessage { return mustJSON(t, in) }
	st.town.IdeologyInputs = stored(IdeologyInputs{Day: today, Raids: []Raid{{ID: "late-neighbour", Severity: 0.8}}})
	require.True(t, s.needsEngine(st), "a raid stored today goes to the engine at once")
	handed := func(ids ...string) json.RawMessage {
		sum := Summary{Operations: &OperationState{Version: 1, Through: s.now().UnixMilli()}, Ideology: &IdeologyView{Raided: ids}}
		return mustJSON(t, sum)
	}
	st.town.Summary = handed("late-neighbour")
	require.False(t, s.needsEngine(st), "and not again once the town has been handed it")
	st.town.IdeologyInputs = stored(IdeologyInputs{Day: today, Raids: []Raid{{ID: "late-neighbour", Severity: 0.8}, {ID: "another", Severity: 0.5}}})
	require.True(t, s.needsEngine(st), "a second raid the same day is owed in its turn")
	st.town.Summary = handed()
	st.town.IdeologyInputs = stored(IdeologyInputs{Day: today - 1, Raids: []Raid{{ID: "before-midnight", Severity: 0.8}}})
	require.True(t, s.needsEngine(st), "yesterday's raid not yet handed is owed after midnight")
	st.town.IdeologyInputs = stored(IdeologyInputs{Day: today - 2, Raids: []Raid{{ID: "long-gone", Severity: 0.8}}})
	require.False(t, s.needsEngine(st), "two days on it is not")
	st.town.IdeologyInputs = stored(IdeologyInputs{Day: today, Raids: []Raid{{ID: strings.Repeat("x", 81), Severity: 0.8}}})
	require.False(t, s.needsEngine(st), "nor one the engine could never keep")
	st.town.IdeologyInputs = json.RawMessage(`{"day":"x"}`)
	require.False(t, s.needsEngine(st))
}

func TestCarryRaidsKeepsWhatTheTownHasNotBeenHanded(t *testing.T) {
	stored := mustJSON(t, IdeologyInputs{Day: 100, Raids: []Raid{{ID: "100:a", Severity: 0.5}, {ID: "100:b", Severity: 0.6, Day: 100}, {ID: "98:old", Severity: 0.7, Day: 98}}})
	handedA := Summary{Ideology: &IdeologyView{Raided: []string{"100:a"}}}
	// The next tick that day no longer draws them: the one handed goes, the one not yet handed stays.
	next := carryRaids(IdeologyInputs{Day: 100}, stored, handedA)
	require.Equal(t, []Raid{{ID: "100:b", Severity: 0.6, Day: 100}}, next.Raids)
	// After midnight, beside the new day's: yesterday's not yet handed stays, with its day.
	next = carryRaids(IdeologyInputs{Day: 101, Raids: []Raid{{ID: "101:c", Severity: 0.4}}}, stored, handedA)
	require.Equal(t, []Raid{{ID: "101:c", Severity: 0.4, Day: 101}, {ID: "100:b", Severity: 0.6, Day: 100}}, next.Raids)
	// The same raid drawn again is kept once; two days on nothing is carried.
	next = carryRaids(IdeologyInputs{Day: 100, Raids: []Raid{{ID: "100:b", Severity: 0.6}}}, stored, Summary{})
	require.Equal(t, []Raid{{ID: "100:b", Severity: 0.6, Day: 100}, {ID: "100:a", Severity: 0.5, Day: 100}}, next.Raids)
	require.Nil(t, carryRaids(IdeologyInputs{Day: 102}, stored, Summary{}).Raids)
	// Nothing stored, or nothing readable: the new inputs as they are.
	require.Nil(t, carryRaids(IdeologyInputs{Day: 100}, nil, Summary{}).Raids)
	require.Nil(t, carryRaids(IdeologyInputs{Day: 100}, json.RawMessage(`{"raids":5}`), Summary{}).Raids)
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
