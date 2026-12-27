package engagement

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// ledgerDB is a fresh schema on a disposable local PostgreSQL (ENGAGEMENT_TEST_DATABASE_URL) with
// just enough of AG's tables and migration 903, which made the ledger's tables.
func ledgerDB(t *testing.T) (*sql.DB, *sql.DB) {
	t.Helper()
	dsn := os.Getenv("ENGAGEMENT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set ENGAGEMENT_TEST_DATABASE_URL to a disposable local PostgreSQL to test the ledger")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = admin.Close() })
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "engagement_" + hex.EncodeToString(suffix)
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
CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user', email TEXT NOT NULL DEFAULT '',
	username TEXT, status TEXT NOT NULL DEFAULT 'active', balance DECIMAL(20,8) NOT NULL DEFAULT 0,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), deleted_at TIMESTAMPTZ);
CREATE TABLE usage_logs (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
	input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0, cache_creation_tokens INT NOT NULL DEFAULT 0,
	cache_read_tokens INT NOT NULL DEFAULT 0, actual_cost DECIMAL(20,10) NOT NULL DEFAULT 0,
	billing_type SMALLINT NOT NULL DEFAULT 0, model TEXT NOT NULL DEFAULT 'm', requested_model TEXT, user_agent TEXT);
CREATE TABLE redeem_codes (id BIGSERIAL PRIMARY KEY, code TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, value DECIMAL(20,8) NOT NULL,
	status TEXT NOT NULL DEFAULT 'used', used_by BIGINT, used_at TIMESTAMPTZ);
CREATE TABLE user_affiliate_ledger (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, action VARCHAR(32) NOT NULL,
	amount DECIMAL(20,8) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE user_subscriptions (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, starts_at TIMESTAMPTZ NOT NULL,
	expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), deleted_at TIMESTAMPTZ);
CREATE TABLE payment_orders (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, amount DECIMAL(20,8) NOT NULL, recharge_code VARCHAR(64) NOT NULL DEFAULT '',
	order_type VARCHAR(20) NOT NULL DEFAULT 'balance', status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED', refund_amount DECIMAL(20,8) NOT NULL DEFAULT 0, refund_at TIMESTAMPTZ);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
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
}

// A row still being written (its transaction open) is never jumped by a row written after it.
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
	_, err = db.Exec(`UPDATE usage_logs SET created_at = NOW() - INTERVAL '30 minutes' WHERE id = $1`, ids[2])
	require.NoError(t, err)
	n, err = store.Ingest(ctx, 1, 7)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	n, err = store.Ingest(ctx, 1, 7)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	requests, input, watermark := ledgerTotals(t, db)
	require.Equal(t, int64(4), requests)
	require.Equal(t, int64(1+2+3+4), input)
	require.Equal(t, ids[3], watermark)
}

// Exchange rates have a fractional part; the cached rate keeps it, and a missing rate keeps the last.
func TestLedgerKeepsFractionalCNYRate(t *testing.T) {
	db, _ := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	_, err := db.Exec(`INSERT INTO usage_logs (user_id, created_at, actual_cost) VALUES (1, NOW() - INTERVAL '1 hour', 0.4)`)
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
}

// The pending pass reads the weekly rate from settings, falls back to the cached one, and waits
// without either; the readers see live customers only, never administrators or deleted accounts.
func TestStoreReadsWhatTheModelNeeds(t *testing.T) {
	db, _ := ledgerDB(t)
	ctx := context.Background()
	store := Store{DB: db}
	_, err := db.Exec(`
INSERT INTO users (id, role, email, username, balance) VALUES (2, 'admin', 'a@x', 'a', 9), (3, 'user', 'c@x', NULL, 3.5);
INSERT INTO users (id, email, deleted_at) VALUES (4, 'gone@x', NOW());
INSERT INTO usage_logs (user_id, created_at, actual_cost, billing_type, model, requested_model, user_agent) VALUES
	(1, NOW() - INTERVAL '1 day', 0.5, 0, 'claude-x', NULL, 'claude-cli/2.1.0 (external, cli)'),
	(1, NOW() - INTERVAL '1 day', 0.25, 1, 'claude-x', 'claude-y', NULL),
	(2, NOW() - INTERVAL '1 day', 1.0, 0, 'm', NULL, 'curl/8'),
	(4, NOW() - INTERVAL '1 day', 1.0, 0, 'm', NULL, 'curl/8');
INSERT INTO redeem_codes (code, type, value, used_by, used_at) VALUES
	('PAY-3-abc', 'balance', 20, 1, NOW() - INTERVAL '5 days'), ('GIFT-1', 'balance', 5, 1, NOW() - INTERVAL '4 days'),
	('x1', 'admin_balance', -2, 1, NOW() - INTERVAL '2 days'), ('x2', 'admin_concurrency', 5, 1, NOW() - INTERVAL '2 days'),
	('x3', 'admin_balance', 10, 2, NOW()), ('PAY-4-abc', 'balance', 10, 4, NOW());
INSERT INTO redeem_codes (code, type, value, status, used_by, used_at) VALUES ('PAY-5-abc', 'balance', 7, 'unused', 1, NOW());
INSERT INTO user_affiliate_ledger (user_id, action, amount, created_at) VALUES
	(1, 'accrue', 1.5, NOW() - INTERVAL '4 days'), (1, 'transfer', 1.5, NOW() - INTERVAL '3 days'), (2, 'transfer', 9, NOW());
INSERT INTO payment_orders (user_id, amount, recharge_code, order_type, status, refund_amount, refund_at) VALUES
	(1, 20, 'PAY-3-abc', 'balance', 'PARTIALLY_REFUNDED', 6, NOW() - INTERVAL '1 day'), (1, 8, 'PAY-6-abc', 'balance', 'REFUND_REQUESTED', 8, NULL),
	(1, 30, '', 'subscription', 'REFUNDED', 30, NOW()), (2, 5, 'PAY-7-abc', 'balance', 'REFUNDED', 5, NOW());
INSERT INTO user_subscriptions (user_id, created_at, starts_at, expires_at, deleted_at) VALUES
	(1, NOW() - INTERVAL '50 days', NOW() - INTERVAL '9 days', NOW() + INTERVAL '21 days', NULL), (1, NOW(), NOW() - INTERVAL '9 days', NOW() + INTERVAL '90 days', NOW()),
	(3, NOW(), NOW() - INTERVAL '4 days', NOW() + INTERVAL '26 days', NULL), (2, NOW(), NOW(), NOW() + INTERVAL '30 days', NULL);`)
	require.NoError(t, err)

	n, err := store.IngestPending(ctx)
	require.NoError(t, err)
	require.Zero(t, n, "no rate yet: the ledger waits")
	_, err = db.Exec(`INSERT INTO settings (key, value) VALUES ('SUBSCRIPTION_USD_TO_CNY_RATE', '7.1')`)
	require.NoError(t, err)
	n, err = store.IngestPending(ctx)
	require.NoError(t, err)
	require.Equal(t, 4, n)

	customers, err := store.Customers(ctx)
	require.NoError(t, err)
	require.Len(t, customers, 2, "administrators and deleted accounts are not customers")
	require.Equal(t, int64(1), customers[0].ID)
	require.Equal(t, int64(3), customers[1].ID)
	require.InDelta(t, 3.5, customers[1].Balance, 1e-9)

	ledger, err := store.Ledger(ctx)
	require.NoError(t, err)
	require.Len(t, ledger, 1)
	require.Len(t, ledger[1], 1)
	day := ledger[1][0]
	require.Equal(t, DayNumber(time.Now().Add(-24*time.Hour)), day.Day)
	require.InDelta(t, 2, day.Requests, 1e-9)
	require.InDelta(t, 0.75, day.USD, 1e-9)
	require.InDelta(t, 0.75*7.1, day.CNY, 1e-9)

	moves, err := store.BalanceMoves(ctx)
	require.NoError(t, err)
	require.Len(t, moves, 1, "only live customers' balances")
	require.Len(t, moves[1], 5, "used codes, transferred earnings and completed refunds, each once")
	for i, want := range []BalanceMove{{Amount: 20, Source: SourcePayment, Refunded: 6}, {Amount: 5, Source: SourceCode}, {Amount: 1.5, Source: SourceAffiliate}, {Amount: -2, Source: SourceAdmin}, {Amount: -6, Source: SourceRefund}} {
		require.InDelta(t, want.Refunded, moves[1][i].Refunded, 1e-9)
		require.InDelta(t, want.Amount, moves[1][i].Amount, 1e-9)
		require.Equal(t, want.Source, moves[1][i].Source)
	}

	subs, err := store.Subscriptions(ctx)
	require.NoError(t, err)
	require.Len(t, subs, 2)
	require.Len(t, subs[1], 1, "not the one withdrawn")
	require.WithinDuration(t, time.Now().AddDate(0, 0, -50), subs[1][0].Since, 26*time.Hour, "renewed since: they paid when they first took it")
	require.True(t, subs[3][0].Since.Equal(subs[3][0].Starts), "one entered later counts from its start")
	require.WithinDuration(t, time.Now().AddDate(0, 0, 21), subs[1][0].Expires, 26*time.Hour)

	recent, err := store.RecentUse(ctx, 90)
	require.NoError(t, err)
	require.Len(t, recent, 1)
	r := recent[1]
	require.InDelta(t, 0.5, r.BalanceUSD[day.Day], 1e-9, "only balance-billed spend drains the balance")
	require.InDelta(t, 0.75, r.TotalUSD[day.Day], 1e-9)
	total := 0.0
	for _, h := range r.Hours {
		total += h
	}
	require.InDelta(t, 1, total, 1e-9, "two requests in an hour are one hour of use")
	require.Len(t, r.Clients, 1, "a request without a User-Agent names no tool")
	require.Equal(t, "Claude Code", r.Clients[0].Name)
	require.InDelta(t, 0.5/0.75, r.Clients[0].Share, 1e-9)
	require.Len(t, r.Models, 2)
	require.Equal(t, "claude-x", r.Models[0].Model)
	require.InDelta(t, 0.5/0.75, r.Models[0].Share, 1e-9)

	through, err := store.LedgerThrough(ctx)
	require.NoError(t, err)
	require.False(t, through.IsZero())
}
