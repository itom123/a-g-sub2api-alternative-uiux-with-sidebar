package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

// The permanent daily ledger. usage_logs are pruned after the request retention period (90 days in
// production), so the Usage Town beta kept its own per-customer daily record in town_usage_daily,
// fed from usage_logs behind a watermark (town_ledger_state). Both tables come from migration 903
// and keep their town_ names: renaming them would need a reviewed migration for no gain. The town
// is gone; the ledger stays, because lifetime points, levels and continuity need every day.

// settingCNYRate is the weekly CNY per USD the currency worker saves (service.SettingSubscriptionUSDToCNYRate).
const settingCNYRate = "SUBSCRIPTION_USD_TO_CNY_RATE"

// ledgerLockKey keeps ingestion to one instance at a time. It is the key the town's ticks held, so
// an old binary still draining during a deploy and this one never ingest together.
const ledgerLockKey = 0x41477477 // "AGtw"

// ingestBatch is the most usage rows one Ingest reads; a pass takes at most ingestPasses batches.
const (
	ingestBatch  = 5000
	ingestPasses = 40
)

// Store is the package's SQL.
type Store struct {
	DB *sql.DB
}

// CNYRate is the weekly rate in force, else the last usable one the ledger saw, else 0.
func (s Store) CNYRate(ctx context.Context) (float64, error) {
	var raw sql.NullString
	err := s.DB.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = $1`, settingCNYRate).Scan(&raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	if rate, perr := strconv.ParseFloat(strings.TrimSpace(raw.String), 64); perr == nil && rate > 0 && rate < 20 {
		return rate, nil
	}
	var last float64
	if err := s.DB.QueryRowContext(ctx, `SELECT last_cny_rate FROM town_ledger_state WHERE id = 1`).Scan(&last); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	return last, nil
}

// TryLock takes the ingestion lock on its own connection, or reports that another instance holds it.
func (s Store) TryLock(ctx context.Context) (func(), bool, error) {
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return nil, false, err
	}
	var ok bool
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock($1)`, ledgerLockKey).Scan(&ok); err != nil || !ok {
		_ = conn.Close()
		return nil, false, err
	}
	return func() {
		_, _ = conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock($1)`, ledgerLockKey)
		_ = conn.Close()
	}, true, nil
}

// Ingest adds up to `limit` usage rows past the ledger's watermark and returns how many it read.
//
// The watermark is a barrier: rows are taken in id order, and only the unbroken run of rows that
// are ready counts, up to the first that is not, which waits (with every row after it) for a later
// pass. A row is ready when it is two minutes old (created_at, by the database's clock) and the
// transaction that wrote it is older than every transaction still open (its xmin precedes the
// statement snapshot's xmin). So a fresh row is never jumped by an older-dated row after it (async
// or reordered inserts), and a row still being written, invisible now, is never jumped by a row
// written after it: the writer of any later row is then younger than the open one. Each row is
// counted once, when the watermark passes it.
//
// What it relies on: ids come from usage_logs' sequence, so a row's id is taken when its insert
// runs; and an insert's transaction takes its id (xid) as it writes that row. A writer that drew
// an id, then wrote nothing until a younger transaction had written and committed a later row,
// could still be passed; for single-statement inserts (the gateway's) the two moments are
// microseconds apart, and the two-minute rule covers them unless the later row is dated two minutes
// in the past. A transaction left open (idle in transaction) holds the ledger back, never
// forward, until it ends.
func (s Store) Ingest(ctx context.Context, limit int, rate float64) (int, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()
	var last int64
	if err := tx.QueryRowContext(ctx, `SELECT last_usage_log_id FROM town_ledger_state WHERE id = 1 FOR UPDATE`).Scan(&last); err != nil {
		return 0, fmt.Errorf("engagement ledger state: %w", err)
	}
	var next int64
	var n int
	err = tx.QueryRowContext(ctx, `
WITH horizon AS (
	-- How long ago (in transactions) the oldest transaction still open began.
	SELECT age((pg_snapshot_xmin(pg_current_snapshot())::text::bigint % 4294967296)::text::xid) AS open_age
), candidates AS (
	SELECT id, user_id, created_at, input_tokens, output_tokens, cache_creation_tokens, cache_read_tokens, actual_cost,
		created_at < NOW() - INTERVAL '2 minutes' AND age(xmin) > (SELECT open_age FROM horizon) AS ready
	FROM usage_logs
	WHERE id > $1
	ORDER BY id
	LIMIT $2
), batch AS (
	SELECT * FROM candidates
	WHERE id < COALESCE((SELECT MIN(id) FROM candidates WHERE NOT ready), 9223372036854775807)
), daily AS (
	SELECT user_id, (created_at AT TIME ZONE 'Asia/Shanghai')::date AS day, COUNT(*) AS requests,
		SUM(input_tokens) AS input, SUM(output_tokens) AS output,
		SUM(cache_creation_tokens) AS cache_creation, SUM(cache_read_tokens) AS cache_read,
		SUM(actual_cost) AS usd
	FROM batch
	WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = batch.user_id)
	GROUP BY 1, 2
), written AS (
	INSERT INTO town_usage_daily AS t (user_id, bucket_date, requests, input_tokens, output_tokens, cache_creation_tokens, cache_read_tokens, actual_cost_usd, actual_cost_cny, updated_at)
	SELECT user_id, day, requests, input, output, cache_creation, cache_read, usd, usd * $3, NOW() FROM daily
	ON CONFLICT (user_id, bucket_date) DO UPDATE SET
		requests = t.requests + EXCLUDED.requests,
		input_tokens = t.input_tokens + EXCLUDED.input_tokens,
		output_tokens = t.output_tokens + EXCLUDED.output_tokens,
		cache_creation_tokens = t.cache_creation_tokens + EXCLUDED.cache_creation_tokens,
		cache_read_tokens = t.cache_read_tokens + EXCLUDED.cache_read_tokens,
		actual_cost_usd = t.actual_cost_usd + EXCLUDED.actual_cost_usd,
		actual_cost_cny = t.actual_cost_cny + EXCLUDED.actual_cost_cny,
		updated_at = NOW()
	RETURNING 1
)
SELECT COALESCE((SELECT MAX(id) FROM batch), $1), (SELECT COUNT(*) FROM batch)`, last, limit, rate).Scan(&next, &n)
	if err != nil {
		return 0, fmt.Errorf("engagement ledger ingest: %w", err)
	}
	// The comparison with an untyped zero otherwise infers an integer parameter,
	// rejecting ordinary fractional exchange rates before this transaction commits.
	if _, err := tx.ExecContext(ctx, `UPDATE town_ledger_state SET last_usage_log_id = $1, last_cny_rate = CASE WHEN $2::double precision > 0 THEN $2::double precision ELSE last_cny_rate END, updated_at = NOW() WHERE id = 1`, next, rate); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}

// IngestPending brings the ledger up to date (at most ingestPasses batches), under the lock. It
// reports how many usage rows it read, and does nothing without a usable CNY rate.
func (s Store) IngestPending(ctx context.Context) (int, error) {
	release, ok, err := s.TryLock(ctx)
	if err != nil || !ok {
		return 0, err
	}
	defer release()
	rate, err := s.CNYRate(ctx)
	if err != nil || rate <= 0 {
		return 0, err
	}
	total := 0
	for i := 0; i < ingestPasses; i++ {
		n, err := s.Ingest(ctx, ingestBatch, rate)
		total += n
		if err != nil {
			return total, err
		}
		if n < ingestBatch {
			break
		}
	}
	return total, nil
}

// LedgerThrough is when the watermark last moved.
func (s Store) LedgerThrough(ctx context.Context) (time.Time, error) {
	var at time.Time
	err := s.DB.QueryRowContext(ctx, `SELECT updated_at FROM town_ledger_state WHERE id = 1`).Scan(&at)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, nil
	}
	return at, err
}

// Customer is one account the model reads: never an administrator, never a deleted account.
type Customer struct {
	ID        int64
	Email     string
	Username  string
	Status    string
	Balance   float64
	CreatedAt time.Time
}

// Customers are the live, non-administrator accounts.
func (s Store) Customers(ctx context.Context) ([]Customer, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT id, email, COALESCE(username, ''), status, balance::float8, created_at
		FROM users WHERE deleted_at IS NULL AND role <> 'admin' ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []Customer
	for rows.Next() {
		var c Customer
		if err := rows.Scan(&c.ID, &c.Email, &c.Username, &c.Status, &c.Balance, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// Ledger is every live customer's ledger, oldest day first.
func (s Store) Ledger(ctx context.Context) (map[int64][]DayUse, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT d.user_id, (d.bucket_date - DATE '1970-01-01')::bigint, d.requests::float8,
		d.actual_cost_cny::float8, d.actual_cost_usd::float8, d.input_tokens::float8, d.output_tokens::float8,
		d.cache_creation_tokens::float8, d.cache_read_tokens::float8
		FROM town_usage_daily d JOIN users u ON u.id = d.user_id AND u.deleted_at IS NULL AND u.role <> 'admin'
		ORDER BY d.user_id, d.bucket_date`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := map[int64][]DayUse{}
	for rows.Next() {
		var id int64
		var u DayUse
		if err := rows.Scan(&id, &u.Day, &u.Requests, &u.CNY, &u.USD, &u.InputTokens, &u.OutputTokens, &u.CacheWriteTokens, &u.CacheReadTokens); err != nil {
			return nil, err
		}
		out[id] = append(out[id], u)
	}
	return out, rows.Err()
}

// Where a balance move came from.
const (
	SourcePayment   = "payment"   // a completed order's code: the customer paid
	SourceCode      = "code"      // any other balance code they redeemed
	SourceAdmin     = "admin"     // an administrator's credit or deduction
	SourceAffiliate = "affiliate" // referral earnings they moved to the balance
	SourceRefund    = "refund"    // what an order's refund took back
)

// BalanceMove is one recorded change to a customer's balance other than paying for use. Only a
// payment is a top-up; the rest matters because it changes how long the balance lasts.
type BalanceMove struct {
	At     time.Time
	Amount float64
	Source string
	// Refunded is how much of a payment was paid back later.
	Refunded float64
}

// BalanceMoves are every live customer's, oldest first. The PAY- prefix is reserved for the codes
// payment orders redeem (service/payment_recharge_code.go). A refund leaves its code used and takes the
// amount off the balance without a code of its own, so it is read from the order.
func (s Store) BalanceMoves(ctx context.Context) (map[int64][]BalanceMove, error) {
	rows, err := s.DB.QueryContext(ctx, `WITH refunds AS (
			SELECT user_id, recharge_code, refund_at, refund_amount::float8 AS amount FROM payment_orders
			WHERE order_type = 'balance' AND status IN ('REFUNDED', 'PARTIALLY_REFUNDED') AND refund_at IS NOT NULL AND refund_amount > 0
		)
		SELECT m.user_id, m.at, m.amount, m.source, m.refunded FROM (
			SELECT r.used_by AS user_id, r.used_at AS at, r.value::float8 AS amount,
				CASE WHEN r.type = 'admin_balance' THEN 'admin' WHEN r.code LIKE 'PAY-%' THEN 'payment' ELSE 'code' END AS source,
				COALESCE(b.amount, 0) AS refunded
			FROM redeem_codes r LEFT JOIN (SELECT recharge_code, SUM(amount) AS amount FROM refunds GROUP BY 1) b ON b.recharge_code = r.code
			WHERE r.type IN ('balance', 'admin_balance') AND r.status = 'used' AND r.used_at IS NOT NULL AND r.value <> 0
			UNION ALL
			SELECT user_id, created_at, amount::float8, 'affiliate', 0 FROM user_affiliate_ledger
			WHERE action = 'transfer' AND amount <> 0
			UNION ALL
			SELECT user_id, refund_at, -amount, 'refund', 0 FROM refunds
		) m JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL AND u.role <> 'admin'
		ORDER BY m.user_id, m.at`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := map[int64][]BalanceMove{}
	for rows.Next() {
		var id int64
		var m BalanceMove
		if err := rows.Scan(&id, &m.At, &m.Amount, &m.Source, &m.Refunded); err != nil {
			return nil, err
		}
		out[id] = append(out[id], m)
	}
	return out, rows.Err()
}

// Subscription is one a customer held or holds. Renewing one that had lapsed moves Starts to the
// renewal; Since stays when they first took it.
type Subscription struct {
	Since, Starts, Expires time.Time
}

// Subscriptions are every live customer's, without the ones withdrawn.
func (s Store) Subscriptions(ctx context.Context) (map[int64][]Subscription, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT s.user_id, LEAST(s.created_at, s.starts_at), s.starts_at, s.expires_at
		FROM user_subscriptions s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL AND u.role <> 'admin'
		WHERE s.deleted_at IS NULL ORDER BY s.user_id, s.starts_at`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := map[int64][]Subscription{}
	for rows.Next() {
		var id int64
		var sub Subscription
		if err := rows.Scan(&id, &sub.Since, &sub.Starts, &sub.Expires); err != nil {
			return nil, err
		}
		out[id] = append(out[id], sub)
	}
	return out, rows.Err()
}

// RecentUse is what usage_logs still hold about a customer (the retention window): spend by day
// split by what paid for it, when they work, and with which models and tools.
type RecentUse struct {
	// BalanceUSD and TotalUSD are spend by Shanghai day: what the balance paid, and all of it.
	BalanceUSD map[int64]float64
	TotalUSD   map[int64]float64
	// Hours counts the days with use in each Shanghai hour (0–23), so a burst of requests counts once.
	Hours [24]float64
	// Models is spend by model, most first (at most five); Clients by the tool the requests came from.
	Models  []ModelShare
	Clients []Share
}

// ModelShare is one model's share of a customer's recent spend.
type ModelShare struct {
	Model string  `json:"model"`
	USD   float64 `json:"usd"`
	Share float64 `json:"share"`
}

// RecentUse reads the last `days` days of usage_logs for live customers, aggregated in the database.
func (s Store) RecentUse(ctx context.Context, days int) (map[int64]*RecentUse, error) {
	since := time.Now().AddDate(0, 0, -days)
	out := map[int64]*RecentUse{}
	get := func(id int64) *RecentUse {
		r := out[id]
		if r == nil {
			r = &RecentUse{BalanceUSD: map[int64]float64{}, TotalUSD: map[int64]float64{}}
			out[id] = r
		}
		return r
	}
	live := `JOIN users u ON u.id = l.user_id AND u.deleted_at IS NULL AND u.role <> 'admin'`
	rows, err := s.DB.QueryContext(ctx, `SELECT l.user_id, ((l.created_at AT TIME ZONE 'Asia/Shanghai')::date - DATE '1970-01-01')::bigint AS day,
		SUM(l.actual_cost) FILTER (WHERE l.billing_type = 0)::float8, SUM(l.actual_cost)::float8
		FROM usage_logs l `+live+` WHERE l.created_at >= $1 GROUP BY 1, 2`, since)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id, day int64
		var bal, total sql.NullFloat64
		if err := rows.Scan(&id, &day, &bal, &total); err != nil {
			_ = rows.Close()
			return nil, err
		}
		r := get(id)
		r.BalanceUSD[day] += clean(bal.Float64)
		r.TotalUSD[day] += clean(total.Float64)
	}
	if err := closeRows(rows); err != nil {
		return nil, err
	}
	rows, err = s.DB.QueryContext(ctx, `SELECT l.user_id, EXTRACT(HOUR FROM l.created_at AT TIME ZONE 'Asia/Shanghai')::int,
		COUNT(DISTINCT (l.created_at AT TIME ZONE 'Asia/Shanghai')::date)::float8
		FROM usage_logs l `+live+` WHERE l.created_at >= $1 GROUP BY 1, 2`, since)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id int64
		var hour int
		var n float64
		if err := rows.Scan(&id, &hour, &n); err != nil {
			_ = rows.Close()
			return nil, err
		}
		if hour >= 0 && hour < 24 {
			get(id).Hours[hour] += n
		}
	}
	if err := closeRows(rows); err != nil {
		return nil, err
	}
	rows, err = s.DB.QueryContext(ctx, `SELECT l.user_id, LEFT(SPLIT_PART(COALESCE(l.user_agent, ''), '/', 1), 40), SUM(l.actual_cost)::float8
		FROM usage_logs l `+live+` WHERE l.created_at >= $1 GROUP BY 1, 2`, since)
	if err != nil {
		return nil, err
	}
	clients := map[int64]map[string]float64{}
	for rows.Next() {
		var id int64
		var product string
		var usd float64
		if err := rows.Scan(&id, &product, &usd); err != nil {
			_ = rows.Close()
			return nil, err
		}
		if name := clientName(product); name != "" && clean(usd) > 0 {
			if clients[id] == nil {
				clients[id] = map[string]float64{}
			}
			clients[id][name] += usd
		}
	}
	if err := closeRows(rows); err != nil {
		return nil, err
	}
	rows, err = s.DB.QueryContext(ctx, `SELECT user_id, model, usd FROM (
		SELECT l.user_id, COALESCE(NULLIF(l.requested_model, ''), l.model) AS model, SUM(l.actual_cost)::float8 AS usd,
			ROW_NUMBER() OVER (PARTITION BY l.user_id ORDER BY SUM(l.actual_cost) DESC) AS rank
		FROM usage_logs l `+live+` WHERE l.created_at >= $1 GROUP BY 1, 2) ranked WHERE rank <= 5 ORDER BY user_id, usd DESC`, since)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id int64
		var m ModelShare
		if err := rows.Scan(&id, &m.Model, &m.USD); err != nil {
			_ = rows.Close()
			return nil, err
		}
		r := get(id)
		r.Models = append(r.Models, m)
	}
	if err := closeRows(rows); err != nil {
		return nil, err
	}
	for id, r := range out {
		total := 0.0
		for _, v := range r.TotalUSD {
			total += v
		}
		r.Clients = topShares(clients[id], total, 3)
		for i := range r.Models {
			if total > 0 {
				r.Models[i].Share = clean(r.Models[i].USD) / total
			}
		}
	}
	return out, nil
}

// topShares are the largest parts of a total, most first.
func topShares(parts map[string]float64, total float64, top int) []Share {
	out := make([]Share, 0, len(parts))
	for name, v := range parts {
		if total > 0 {
			out = append(out, Share{Name: name, Share: v / total})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Share != out[j].Share {
			return out[i].Share > out[j].Share
		}
		return out[i].Name < out[j].Name
	})
	return out[:min(top, len(out))]
}

func closeRows(rows *sql.Rows) error {
	err := rows.Err()
	if cerr := rows.Close(); err == nil {
		err = cerr
	}
	return err
}
