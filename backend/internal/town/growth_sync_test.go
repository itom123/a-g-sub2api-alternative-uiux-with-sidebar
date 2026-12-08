package town

import (
	"database/sql"
	"encoding/json"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func settledUsageState(t *testing.T, points float64) (*Service, *state) {
	t.Helper()
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	s := NewService(nil, Config{})
	s.now = func() time.Time { return now }
	town := &TownRow{Seed: 4242, Points: points, Tier: s.ladder.TierOf(points).Index,
		SaveGz: []byte("saved"), CaughtUp: true, EngineVersion: s.ladder.EngineVersion,
		GrowthMinutes: s.ladder.MinutesFor(points), KeptHomes: float64(s.ladder.HomesFor(points)),
		AdvancedAt: sql.NullTime{Time: now, Valid: true}, WeatherDay: sql.NullInt64{Int64: s.today(), Valid: true}}
	official, term := s.official(town)
	town.Official, town.OfficialTerm = official.ID, sql.NullInt64{Int64: term, Valid: true}
	st := &state{town: town, up: Upkept{Points: points, Kept: town.KeptHomes, Started: true, Fed: true}}
	return s, st
}

func TestUsageSettlementRunsBelowHalfMinuteAndAfterFullLand(t *testing.T) {
	for _, points := range []float64{40, 4_000, 2_000_000} {
		t.Run(strconv.FormatFloat(points, 'f', -1, 64), func(t *testing.T) {
			s, st := settledUsageState(t, points)
			require.False(t, s.needsEngine(st), "an unchanged saved town needs no extra usage settlement")
			st.up.Points += .001
			require.True(t, s.needsEngine(st), "new genuine usage must reach the save even below the old half-minute threshold or at full land")
		})
	}
}

func TestOrdinaryWorkUsesItsSavedClockRatherThanLastLookedTime(t *testing.T) {
	s, st := settledUsageState(t, 4_000)
	// Use explicit times so the assertion follows the production cursor, not a wall-clock fixture.
	old := s.now().Add(-2 * time.Hour)
	st.town.Summary = mustOperationsJSON(t, old)
	require.True(t, s.needsEngine(st), "a recent upkeep-only look cannot suppress ordinary production")
	st.town.AdvancedAt.Time = old
	st.town.Summary = mustOperationsJSON(t, s.now())
	require.False(t, s.needsEngine(st), "a settled operation cursor prevents duplicate work even if the check timestamp is old")
}

func mustOperationsJSON(t *testing.T, at time.Time) []byte {
	t.Helper()
	value, err := json.Marshal(Summary{Operations: &OperationState{Version: 1, Through: at.UnixMilli()}})
	require.NoError(t, err)
	return value
}
