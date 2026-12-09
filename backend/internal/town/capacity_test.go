package town

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCapacityAdoptionProtectsHistoricalUpkeep(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	rows := map[int64]ledgerRow{0: {points: 45000}}
	legacy := l.maintainDaysFrom(rows, 150, 1000)
	adopted := l.maintainDaysFrom(rows, 150, 150)
	require.Equal(t, legacy.Points, adopted.Points)
	require.GreaterOrEqual(t, adopted.Kept, legacy.Kept)
	// Households since ag-town-18: the large city's districts on top of the core's 320 homes.
	require.Equal(t, l.HouseholdsFor(45000)-240, adopted.Earned-legacy.Earned)
	require.InDelta(t, legacy.Granary, adopted.Granary, 1e-8)
	require.Equal(t, adopted, l.maintainDaysFrom(rows, 150, 150))
	require.NotEqual(t, adopted, l.maintainDays(rows, 150))
	abandoned := l.maintainDaysFrom(rows, 10000, 10000)
	require.Equal(t, "abandoned", abandoned.Condition, "capacity adoption alone cannot revive an unfed city")
	require.Less(t, abandoned.Kept, 1.0)
}

func TestCapacityHeaderIsPermanentAndStrict(t *testing.T) {
	day, err := capacityFromSave(nil, 20795)
	require.NoError(t, err)
	require.EqualValues(t, 20795, day)
	day, err = capacityFromSave(stockSave(t, `{"agCapacity":{"version":1,"adoptedDay":20795,"future":true}}`), 20820)
	require.NoError(t, err)
	require.EqualValues(t, 20795, day)
	for _, header := range []string{`null`, `[]`, `{}`, `{"version":2,"adoptedDay":1}`, `{"version":1,"adoptedDay":1.5}`, `{"version":1,"adoptedDay":"1"}`, `{"version":1,"adoptedDay":9007199254740992}`} {
		_, err := capacityHeaderDay(json.RawMessage(header), 2)
		require.ErrorContains(t, err, "capacity adoption", header)
		require.ErrorContains(t, checkTownSaveWriter(stockSave(t, `{"agCapacity":`+header+`}`)), "capacity adoption", header)
	}
}

func TestCapacityServiceUsesSavedCutoverAndReservationPreservesIt(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx := t.Context()
	first, err := s.state(ctx, 1)
	require.NoError(t, err)
	days, err := s.store.Days(ctx, 1)
	require.NoError(t, err)
	aid, err := s.store.Aid(ctx, 1)
	require.NoError(t, err)
	spent, err := s.store.Spent(ctx, 1)
	require.NoError(t, err)
	today := dayNumber(first.asOf)
	require.Equal(t, s.ladder.MaintainFrom(days, aid, spent, first.asOf, today), first.up)
	file := stockJSON(t, first.town.SaveGz)
	file["agCapacity"] = map[string]any{"version": 1, "adoptedDay": today - 10, "future": true}
	file["agCompatibility"] = map[string]any{"version": 1, "minimumWriter": saveWriterVersion}
	text, err := json.Marshal(file)
	require.NoError(t, err)
	_, err = db.Exec(`UPDATE towns SET save_gz=$2 WHERE user_id=$1`, 1, stockSave(t, string(text)))
	require.NoError(t, err)
	adopted, err := s.state(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, s.ladder.MaintainFrom(days, aid, spent, adopted.asOf, today-10), adopted.up)
	require.NotEqual(t, first.up.Purse, adopted.up.Purse, "the stored cutover actually affects costs")
	err = s.SendGift(ctx, 1, public[2], GoodAmount{"fish", 5}, "capacity-preserve-adoption")
	require.NoError(t, err)
	after, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, stockJSON(t, stockSave(t, string(text)))["agCapacity"], stockJSON(t, after.SaveGz)["agCapacity"])
	require.Equal(t, 10, savedStock(t, s.store, 1, "fish"))
}
