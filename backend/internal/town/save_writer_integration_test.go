package town

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFutureSaveRollbackLeavesTownAndTransferLedgerUntouched(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx := t.Context()
	before, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	file := stockJSON(t, before.SaveGz)
	file["agCompatibility"] = map[string]any{"version": 1, "minimumWriter": saveWriterVersion + 1}
	text, err := json.Marshal(file)
	require.NoError(t, err)
	compressed := stockSave(t, string(text))
	_, err = db.Exec(`UPDATE towns SET save_gz=$2 WHERE user_id=$1`, 1, compressed)
	require.NoError(t, err)
	before, err = s.store.Town(ctx, 1)
	require.NoError(t, err)
	s.engine = &Engine{node: "this-node-must-not-start"}
	more, err := s.Advance(ctx, 1)
	require.False(t, more)
	require.ErrorIs(t, err, ErrTownSaveReadOnly)
	var outage engineFailure
	require.False(t, errors.As(err, &outage), "one newer town must not rest the shared engine")
	require.Zero(t, s.failures)
	require.True(t, s.restUntil.IsZero())
	after, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, before, after, "even Looked/upkeep metadata must not be committed during rollback")
	err = s.SendGift(ctx, 1, public[2], GoodAmount{"fish", 5}, "future-save-no-reservation")
	require.ErrorIs(t, err, ErrTownSaveReadOnly)
	after, err = s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, before, after, "a refused reservation leaves stock, versions and summary untouched")
	var transfers, deliveries, requests int
	require.NoError(t, db.QueryRow(`SELECT (SELECT COUNT(*) FROM town_transfers),
		(SELECT COUNT(*) FROM town_transfer_deliveries), (SELECT COUNT(*) FROM town_transfer_requests)`).Scan(&transfers, &deliveries, &requests))
	require.Zero(t, transfers)
	require.Zero(t, deliveries)
	require.Zero(t, requests)
}
