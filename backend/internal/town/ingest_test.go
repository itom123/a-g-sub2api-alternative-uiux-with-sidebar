package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

// ledgerDB is a fresh schema on the disposable local PostgreSQL (TOWN_TEST_DATABASE_URL) with just
// enough of AG's tables and migration 903, and a function that drops it.
func ledgerDB(t *testing.T) (*sql.DB, *sql.DB) {
	t.Helper()
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable local PostgreSQL to test the ledger")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = admin.Close() })
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "town_ledger_" + hex.EncodeToString(suffix)
	_, err = admin.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	t.Cleanup(func() { _, _ = admin.Exec("DROP SCHEMA " + schema + " CASCADE") })
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	open := func() *sql.DB {
		db, err := sql.Open("postgres", u.String())
		require.NoError(t, err)
		t.Cleanup(func() { _ = db.Close() })
		return db
	}
	db := open()
	_, err = db.Exec(`
CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user', email TEXT NOT NULL DEFAULT '', deleted_at TIMESTAMPTZ);
CREATE TABLE usage_logs (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
	input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0, cache_creation_tokens INT NOT NULL DEFAULT 0,
	cache_read_tokens INT NOT NULL DEFAULT 0, actual_cost DECIMAL(20,10) NOT NULL DEFAULT 0);
INSERT INTO users (id) VALUES (1);`)
	require.NoError(t, err)
	migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "903_fork_usage_town.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	return db, open()
}

// ledgerTotals are the ledger's requests and input tokens for customer 1, and its watermark.
func ledgerTotals(t *testing.T, db *sql.DB) (int64, int64, int64) {
	t.Helper()
	var requests, input, watermark int64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(requests), 0), COALESCE(SUM(input_tokens), 0) FROM town_usage_daily WHERE user_id = 1`).Scan(&requests, &input))
	require.NoError(t, db.QueryRow(`SELECT last_usage_log_id FROM town_ledger_state WHERE id = 1`).Scan(&watermark))
	return requests, input, watermark
}

// A fresh row with a lower id holds back an older-dated row after it, so neither is skipped: both
// are counted, once each, when the fresh one has aged.
func TestLedgerWaitsForAFreshRowBeforeLaterOnes(t *testing.T) {
	db, _ := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	var fresh, older int64
	require.NoError(t, db.QueryRow(`INSERT INTO usage_logs (user_id, created_at, input_tokens) VALUES (1, NOW(), 100) RETURNING id`).Scan(&fresh))
	require.NoError(t, db.QueryRow(`INSERT INTO usage_logs (user_id, created_at, input_tokens) VALUES (1, NOW() - INTERVAL '1 hour', 10) RETURNING id`).Scan(&older))
	require.Less(t, fresh, older)

	n, err := store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Zero(t, n, "the fresh row holds back the older-dated row after it")
	requests, input, watermark := ledgerTotals(t, db)
	require.Zero(t, requests)
	require.Zero(t, input)
	require.Less(t, watermark, fresh, "the watermark does not pass the fresh row")

	// Two minutes on, the fresh row is ready: both are counted, once.
	_, err = db.Exec(`UPDATE usage_logs SET created_at = created_at - INTERVAL '3 minutes' WHERE id = $1`, fresh)
	require.NoError(t, err)
	n, err = store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Equal(t, 2, n)
	requests, input, watermark = ledgerTotals(t, db)
	require.Equal(t, int64(2), requests)
	require.Equal(t, int64(110), input)
	require.Equal(t, older, watermark)
	n, err = store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Zero(t, n, "nothing counted twice")
	requests, input, _ = ledgerTotals(t, db)
	require.Equal(t, int64(2), requests)
	require.Equal(t, int64(110), input)
}

// A row still being written (its transaction open) is never jumped by a row written after it: the
// later row waits until the open one commits, then both are counted once.
func TestLedgerNeverJumpsARowStillBeingWritten(t *testing.T) {
	db, other := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	writing, err := other.BeginTx(ctx, nil)
	require.NoError(t, err)
	defer func() { _ = writing.Rollback() }()
	var open, later int64
	require.NoError(t, writing.QueryRow(`INSERT INTO usage_logs (user_id, created_at, input_tokens) VALUES (1, NOW() - INTERVAL '1 hour', 100) RETURNING id`).Scan(&open))
	require.NoError(t, db.QueryRow(`INSERT INTO usage_logs (user_id, created_at, input_tokens) VALUES (1, NOW() - INTERVAL '1 hour', 10) RETURNING id`).Scan(&later))
	require.Less(t, open, later)

	n, err := store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Zero(t, n, "the later row waits while the earlier one is still being written")
	_, _, watermark := ledgerTotals(t, db)
	require.Less(t, watermark, open)

	require.NoError(t, writing.Commit())
	n, err = store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Equal(t, 2, n)
	requests, input, watermark := ledgerTotals(t, db)
	require.Equal(t, int64(2), requests)
	require.Equal(t, int64(110), input)
	require.Equal(t, later, watermark)
}

// Rows ready in order are all counted in one pass, and a fresh row stops the pass there.
func TestLedgerCountsTheReadyRunAndStopsAtTheFirstFreshRow(t *testing.T) {
	db, _ := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	ids := make([]int64, 4)
	for i, ago := range []string{"1 hour", "50 minutes", "0 seconds", "40 minutes"} {
		require.NoError(t, db.QueryRow(`INSERT INTO usage_logs (user_id, created_at, input_tokens) VALUES (1, NOW() - $1::interval, $2) RETURNING id`, ago, 1+i).Scan(&ids[i]))
	}
	n, err := store.Ingest(ctx, 5000, 7)
	require.NoError(t, err)
	require.Equal(t, 2, n, "the two ready rows before the fresh one")
	requests, input, watermark := ledgerTotals(t, db)
	require.Equal(t, int64(2), requests)
	require.Equal(t, int64(1+2), input)
	require.Equal(t, ids[1], watermark)
	// A small batch limit stops a pass early too, and the next pass carries on from there.
	_, err = db.Exec(`UPDATE usage_logs SET created_at = NOW() - INTERVAL '30 minutes' WHERE id = $1`, ids[2])
	require.NoError(t, err)
	n, err = store.Ingest(ctx, 1, 7)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	n, err = store.Ingest(ctx, 1, 7)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	requests, input, watermark = ledgerTotals(t, db)
	require.Equal(t, int64(4), requests)
	require.Equal(t, int64(1+2+3+4), input)
	require.Equal(t, ids[3], watermark)
}

// Exchange rates normally have a fractional part. Keep it in the watermark's
// cached rate as well as the daily conversion, including ticks with no new rows.
func TestLedgerKeepsFractionalCNYRate(t *testing.T) {
	db, _ := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	_, err := db.Exec(`INSERT INTO usage_logs (user_id, created_at, actual_cost)
		VALUES (1, NOW() - INTERVAL '1 hour', 0.4)`)
	require.NoError(t, err)
	n, err := store.Ingest(ctx, 5000, 7.25)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	var rate, usd, cny float64
	require.NoError(t, db.QueryRow(`SELECT last_cny_rate FROM town_ledger_state WHERE id = 1`).Scan(&rate))
	require.Equal(t, 7.25, rate)
	require.NoError(t, db.QueryRow(`SELECT actual_cost_usd, actual_cost_cny FROM town_usage_daily WHERE user_id = 1`).Scan(&usd, &cny))
	require.InDelta(t, 0.4, usd, 1e-10)
	require.InDelta(t, 2.9, cny, 1e-10)
	for _, nextRate := range []float64{6.85, 0, -1} {
		n, err = store.Ingest(ctx, 5000, nextRate)
		require.NoError(t, err)
		require.Zero(t, n)
		require.NoError(t, db.QueryRow(`SELECT last_cny_rate FROM town_ledger_state WHERE id = 1`).Scan(&rate))
		require.Equal(t, 6.85, rate, "a positive fractional rate updates the cache; a missing rate keeps it")
	}
	requests, _, _ := ledgerTotals(t, db)
	require.Equal(t, int64(1), requests, "empty ticks never count the request again")
}
