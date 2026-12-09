package town

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/lib/pq"
)

// settingCNYRate is the weekly CNY per USD the currency worker saves (see service.SettingSubscriptionUSDToCNYRate).
const settingCNYRate = "SUBSCRIPTION_USD_TO_CNY_RATE"

// lockKey is the advisory lock that keeps the ticks to one instance.
const lockKey = 0x41477477 // "AGtw"

var shanghai = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Shanghai"); err == nil {
		return loc
	}
	return time.FixedZone("CST", 8*3600)
}()

// Store is the town's SQL.
type townReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

type Store struct {
	DB              *sql.DB
	txReader        townReader
	afterDeliveries func(context.Context, *sql.Tx, []Delivery) error
}

func (s Store) read() townReader {
	if s.txReader != nil {
		return s.txReader
	}
	return s.DB
}

// TownRow is one customer's town as kept.
type TownRow struct {
	UserID    int64
	PublicID  string
	Seed      int64
	Stem      string
	Name      string
	Tier      int
	Condition string
	// Points are the lifetime points the engine last grew the town for.
	Points        float64
	GrowthMinutes float64
	// RebuildMinutes are game minutes of building owed back for buildings lost to upkeep.
	RebuildMinutes float64
	// KeptHomes and Hungry are the upkeep the engine last applied.
	KeptHomes float64
	Hungry    bool
	// CouncilAt is when the official last held a huddle (碰头会), its council session.
	CouncilAt sql.NullTime
	// RepairMinutes are game minutes of rebuilding owed for what disasters brought down; WeatherDay
	// the last calendar day whose disaster the town has had; DisasterAt when one last did it harm.
	RepairMinutes float64
	WeatherDay    sql.NullInt64
	DisasterAt    sql.NullTime
	// Official and OfficialTerm are the temperament and term of the official the engine last ran with.
	Official      string
	OfficialTerm  sql.NullInt64
	PendingGoods  map[string]int
	Summary       json.RawMessage
	SaveGz        []byte
	EngineVersion string
	Version       int64
	CaughtUp      bool
	RegionX       sql.NullInt64
	RegionY       sql.NullInt64
	PictureAt     sql.NullTime
	AdvancedAt    sql.NullTime
	UpdatedAt     time.Time
	// IdeologyInputs are what the region hands the town for its next call (ideology.go), or empty.
	IdeologyInputs json.RawMessage
}

// Event is one line of a town's journal.
type Event struct {
	At   time.Time       `json:"at"`
	Kind string          `json:"kind"`
	Data json.RawMessage `json:"data"`
}

// CNYRate is the weekly rate in force, else the last usable one the ledger saw, else 0.
func (s Store) CNYRate(ctx context.Context) (float64, error) {
	var raw sql.NullString
	err := s.read().QueryRowContext(ctx, `SELECT value FROM settings WHERE key = $1`, settingCNYRate).Scan(&raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	if rate, perr := strconv.ParseFloat(strings.TrimSpace(raw.String), 64); perr == nil && rate > 0 && rate < 20 {
		return rate, nil
	}
	var last float64
	if err := s.read().QueryRowContext(ctx, `SELECT last_cny_rate FROM town_ledger_state WHERE id = 1`).Scan(&last); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	return last, nil
}

// Ingest adds up to `limit` usage rows past the ledger's watermark and returns how many it read.
//
// The watermark is a barrier: rows are taken in id order, and only the unbroken run of rows that
// are ready counts, up to the first that is not, which waits (with every row after it) for a later
// tick. A row is ready when it is two minutes old (created_at, by the database's clock) and the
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
		return 0, fmt.Errorf("town ledger state: %w", err)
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
		return 0, fmt.Errorf("town ledger ingest: %w", err)
	}
	// The comparison with an untyped zero otherwise infers an integer parameter,
	// rejecting ordinary fractional exchange rates before this transaction commits.
	if _, err := tx.ExecContext(ctx, `UPDATE town_ledger_state SET last_usage_log_id = $1, last_cny_rate = CASE WHEN $2::double precision > 0 THEN $2::double precision ELSE last_cny_rate END, updated_at = NOW() WHERE id = 1`, next, rate); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}

// SpendCNY is a customer's lifetime spend in yuan, from the ledger (a ledger check; the town grows by points).
func (s Store) SpendCNY(ctx context.Context, userID int64) (float64, error) {
	var v sql.NullFloat64
	err := s.read().QueryRowContext(ctx, `SELECT SUM(actual_cost_cny)::float8 FROM town_usage_daily WHERE user_id = $1`, userID).Scan(&v)
	return v.Float64, err
}

// Days is a customer's ledger, oldest first.
func (s Store) Days(ctx context.Context, userID int64) ([]DayUse, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT bucket_date, requests::float8, actual_cost_cny::float8, input_tokens::float8, output_tokens::float8,
		cache_creation_tokens::float8, cache_read_tokens::float8 FROM town_usage_daily WHERE user_id = $1 ORDER BY bucket_date`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []DayUse
	for rows.Next() {
		var d time.Time
		var day DayUse
		if err := rows.Scan(&d, &day.Requests, &day.CNY, &day.InputTokens, &day.OutputTokens, &day.CacheWriteTokens, &day.CacheReadTokens); err != nil {
			return nil, err
		}
		day.Date = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, shanghai)
		out = append(out, day)
	}
	return out, rows.Err()
}

// DaysMany supplies one authorized admin page without one query per customer.
func (s Store) DaysMany(ctx context.Context, ids []int64) (map[int64][]DayUse, error) {
	out := map[int64][]DayUse{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.read().QueryContext(ctx, `SELECT user_id, bucket_date, requests::float8, actual_cost_cny::float8, input_tokens::float8, output_tokens::float8,
		cache_creation_tokens::float8, cache_read_tokens::float8 FROM town_usage_daily WHERE user_id=ANY($1) ORDER BY user_id,bucket_date`, pq.Array(ids))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id int64
		var d time.Time
		var day DayUse
		if err := rows.Scan(&id, &d, &day.Requests, &day.CNY, &day.InputTokens, &day.OutputTokens, &day.CacheWriteTokens, &day.CacheReadTokens); err != nil {
			return nil, err
		}
		day.Date = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, shanghai)
		out[id] = append(out[id], day)
	}
	return out, rows.Err()
}

const townColumns = `user_id, public_id::text, seed, stem, name, tier, condition, points, growth_minutes, rebuild_minutes, kept_homes, hungry, council_at,
	repair_minutes, weather_day, disaster_at, official, official_term, pending_goods, summary, save_gz, engine_version, version, caught_up, region_x, region_y, picture_at, advanced_at, updated_at, ideology_inputs`

func scanTown(row interface{ Scan(...any) error }) (*TownRow, error) {
	t := &TownRow{}
	var goods []byte
	var summary, ideology []byte
	if err := row.Scan(&t.UserID, &t.PublicID, &t.Seed, &t.Stem, &t.Name, &t.Tier, &t.Condition, &t.Points, &t.GrowthMinutes, &t.RebuildMinutes, &t.KeptHomes, &t.Hungry, &t.CouncilAt,
		&t.RepairMinutes, &t.WeatherDay, &t.DisasterAt, &t.Official, &t.OfficialTerm, &goods, &summary, &t.SaveGz, &t.EngineVersion, &t.Version, &t.CaughtUp, &t.RegionX, &t.RegionY, &t.PictureAt, &t.AdvancedAt, &t.UpdatedAt, &ideology); err != nil {
		return nil, err
	}
	t.IdeologyInputs = json.RawMessage(ideology)
	t.PendingGoods = map[string]int{}
	if len(goods) > 0 {
		_ = json.Unmarshal(goods, &t.PendingGoods)
	}
	t.Summary = json.RawMessage(summary)
	return t, nil
}

// Town is a customer's town, or nil when they have none yet.
func (s Store) Town(ctx context.Context, userID int64) (*TownRow, error) {
	t, err := scanTown(s.read().QueryRowContext(ctx, `SELECT `+townColumns+` FROM towns WHERE user_id = $1`, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return t, err
}

// HasTown says whether a customer's town row exists.
func (s Store) HasTown(ctx context.Context, userID int64) (bool, error) {
	var ok bool
	err := s.read().QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM towns WHERE user_id = $1)`, userID).Scan(&ok)
	return ok, err
}

// UsedStems are the name stems towns already have.
func (s Store) UsedStems(ctx context.Context) (map[string]bool, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT stem FROM towns WHERE stem <> ''`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	used := map[string]bool{}
	for rows.Next() {
		var stem string
		if err := rows.Scan(&stem); err != nil {
			return nil, err
		}
		used[stem] = true
	}
	return used, rows.Err()
}

// EnsureTown creates a customer's town row (to be founded by the next tick) unless it exists. A
// stem already taken by another town fails with a unique violation (see isStemTaken).
func (s Store) EnsureTown(ctx context.Context, userID, seed int64, publicID, stem string) error {
	_, err := s.DB.ExecContext(ctx, `INSERT INTO towns (user_id, public_id, seed, stem) SELECT $1, $2::uuid, $3, $4 WHERE EXISTS (SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL) ON CONFLICT (user_id) DO NOTHING`, userID, publicID, seed, stem)
	return err
}

// isStemTaken says whether an insert lost a race for a stem.
func isStemTaken(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && string(pqErr.Code) == "23505" && strings.Contains(pqErr.Constraint, "stem")
}

// UsersWithoutTown are customers with usage in the ledger and no town yet.
func (s Store) UsersWithoutTown(ctx context.Context, limit int) ([]int64, error) {
	return s.ids(ctx, `SELECT DISTINCT d.user_id FROM town_usage_daily d
		JOIN users u ON u.id = d.user_id AND u.deleted_at IS NULL
		LEFT JOIN towns t ON t.user_id = d.user_id
		WHERE t.user_id IS NULL ORDER BY d.user_id LIMIT $1`, limit)
}

// Candidates are towns that may need the engine: unfinished, new use since they were last looked
// at, goods waiting, a raid they have not been handed (today being the day number), or not looked
// at for an hour (granaries run out and days close with time). The service decides cheaply whether
// to run.
func (s Store) Candidates(ctx context.Context, limit int, engineVersion string, today int64) ([]int64, error) {
	return s.ids(ctx, `SELECT t.user_id FROM towns t
		JOIN users u ON u.id = t.user_id AND u.deleted_at IS NULL
		WHERE t.engine_version <> $2 OR t.save_gz IS NULL OR NOT t.caught_up OR t.pending_goods <> '{}'::jsonb
			OR t.advanced_at IS NULL OR t.advanced_at < NOW() - INTERVAL '1 hour'
			OR EXISTS (SELECT 1 FROM town_usage_daily d WHERE d.user_id = t.user_id AND d.updated_at > t.advanced_at)
			OR EXISTS (SELECT 1 FROM town_transfer_deliveries d WHERE d.user_id=t.user_id AND d.delivered<d.amount AND d.next_attempt_at<=NOW())
			OR EXISTS (SELECT 1 FROM town_commands c WHERE c.user_id=t.user_id AND c.state='queued')
			OR `+raidsOwedSQL("$3")+`
		ORDER BY (t.save_gz IS NULL) DESC, t.advanced_at ASC NULLS FIRST
		LIMIT $1`, limit, engineVersion, today)
}

func (s Store) ids(ctx context.Context, query string, args ...any) ([]int64, error) {
	rows, err := s.read().QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// Applied is the upkeep an engine call applied, the condition it leaves the town in, whether it held
// a council session, and the points its official drew from the purse.
type Applied struct {
	Condition string
	KeptHomes float64
	Hungry    bool
	Council   bool
	Spent     float64
	// Harmed: a disaster brought something down or damaged it in this call.
	Harmed bool
	// Commands are the queued orders handed to the engine in this call; its receipts settle them with the save.
	Commands []int64
}

// Advanced records an engine answer: the new town, what AG shows beside it, and its journal.
// Goods waiting for it are cleared only when they were the ones handed to the engine.
func (s Store) Advanced(ctx context.Context, userID int64, out AdvanceOutput, saveGz []byte, points float64, appliedGoods map[string]int, applied Applied, events []Event, expectedVersion int64, deliveries []Delivery) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := settlementLock(ctx, tx); err != nil {
		return err
	}
	var pending []byte
	var currentVersion int64
	if err := tx.QueryRowContext(ctx, `SELECT t.version,t.pending_goods FROM towns t JOIN users u ON u.id=t.user_id
		WHERE t.user_id=$1 AND u.deleted_at IS NULL FOR UPDATE OF t,u`, userID).Scan(&currentVersion, &pending); err != nil {
		return err
	}
	if currentVersion != expectedVersion {
		return ErrTownChanged
	}
	left := map[string]int{}
	_ = json.Unmarshal(pending, &left)
	for g, n := range appliedGoods {
		left[g] -= n
		if left[g] == 0 {
			delete(left, g)
		}
	}
	leftJSON, _ := json.Marshal(left)
	summary := out.Summary
	if len(summary) == 0 {
		summary = json.RawMessage(`{}`)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE towns SET name = $2, tier = $3, condition = $4, points = $5, growth_minutes = $6, rebuild_minutes = $7,
		kept_homes = $8, hungry = $9, summary = $10, save_gz = $11, engine_version = $12, version = version + 1, caught_up = $13, pending_goods = $14,
		advanced_at = NOW(), updated_at = NOW()
		WHERE user_id = $1`,
		userID, out.Name, out.Tier, applied.Condition, points, out.GrowthMinutes, out.RebuildMinutes, applied.KeptHomes, applied.Hungry,
		[]byte(summary), saveGz, out.EngineVersion, out.Done, leftJSON); err != nil {
		return err
	}
	if applied.Council {
		if _, err := tx.ExecContext(ctx, `UPDATE towns SET council_at = NOW() WHERE user_id = $1`, userID); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE towns SET repair_minutes = $2, weather_day = COALESCE($3, weather_day),
		official = COALESCE($4, official), official_term = COALESCE($5, official_term),
		disaster_at = CASE WHEN $6 THEN NOW() ELSE disaster_at END WHERE user_id = $1`,
		userID, out.RepairMinutes, out.WeatherDay, out.officialID(), out.officialTerm(), applied.Harmed); err != nil {
		return err
	}
	if err := addSpend(ctx, tx, userID, time.Now(), "official", applied.Spent); err != nil {
		return err
	}
	if err := insertEvents(ctx, tx, userID, events); err != nil {
		return err
	}
	if err := confirmDeliveries(ctx, tx, userID, deliveries, out.Deliveries, time.Now()); err != nil {
		return err
	}
	if err := settleCommands(ctx, tx, userID, applied.Commands, out.Receipts); err != nil {
		return err
	}
	if len(deliveries) > 0 && s.afterDeliveries != nil {
		if err := s.afterDeliveries(ctx, tx, deliveries); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// Looked marks a town as looked at without running the engine (the homes it keeps and its works
// stay as they are): its condition today, the homes kept to the hundredth, and the journal lines a
// change of condition writes.
func (s Store) Looked(ctx context.Context, userID int64, condition string, keptHomes float64, events []Event, expectedVersion int64) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	res, err := tx.ExecContext(ctx, `UPDATE towns t SET advanced_at=NOW(),condition=$2,kept_homes=$3
		WHERE user_id=$1 AND version=$4 AND EXISTS(SELECT 1 FROM users u WHERE u.id=t.user_id AND u.deleted_at IS NULL)`, userID, condition, keptHomes, expectedVersion)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrTownChanged
	}
	if err := insertEvents(ctx, tx, userID, events); err != nil {
		return err
	}
	return tx.Commit()
}

// Stale asks for the engine on the next tick (the page saw the town's upkeep change before the
// ticks did).
func (s Store) Stale(ctx context.Context, userID int64) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE towns SET caught_up = FALSE WHERE user_id = $1 AND caught_up`, userID)
	return err
}

type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

func insertEvents(ctx context.Context, db execer, userID int64, events []Event) error {
	for _, e := range events {
		at := e.At
		if at.IsZero() {
			at = time.Now()
		}
		data := e.Data
		if len(data) == 0 {
			data = json.RawMessage(`{}`)
		}
		if _, err := db.ExecContext(ctx, `INSERT INTO town_events (user_id, at, kind, data) VALUES ($1, $2, $3, $4)`, userID, at, e.Kind, []byte(data)); err != nil {
			return err
		}
	}
	return nil
}

// AppendEvents adds journal lines outside an advance (the region's news).
func (s Store) AppendEvents(ctx context.Context, userID int64, events []Event) error {
	return insertEvents(ctx, s.DB, userID, events)
}

// Events are a town's latest journal lines, newest first.
func (s Store) Events(ctx context.Context, userID int64, limit int) ([]Event, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT at, kind, data FROM town_events WHERE user_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []Event{}
	for rows.Next() {
		var e Event
		var data []byte
		if err := rows.Scan(&e.At, &e.Kind, &data); err != nil {
			return nil, err
		}
		e.Data = json.RawMessage(data)
		out = append(out, e)
	}
	return out, rows.Err()
}

// addSpend records points a town's official drew from its purse, by day (Asia/Shanghai) and kind
// ("official": building and council sessions; "aid": grain sent to neighbours).
func addSpend(ctx context.Context, db execer, userID int64, at time.Time, kind string, points float64) error {
	points = math.Round(points*1e4) / 1e4
	if points <= 0 {
		return nil
	}
	_, err := db.ExecContext(ctx, `INSERT INTO town_spend_daily (user_id, bucket_date, kind, points) VALUES ($1, $2::date, $3, $4)
		ON CONFLICT (user_id, bucket_date, kind) DO UPDATE SET points = town_spend_daily.points + EXCLUDED.points, updated_at = NOW()`,
		userID, at.In(shanghai).Format("2006-01-02"), kind, points)
	return err
}

// AddSpend records points drawn from a town's purse outside an engine call (grain sent to a neighbour).
func (s Store) AddSpend(ctx context.Context, userID int64, at time.Time, kind string, points float64) error {
	return addSpend(ctx, s.DB, userID, at, kind, points)
}

// Spent is what a town's official has drawn from its purse, by day, oldest first.
func (s Store) Spent(ctx context.Context, userID int64) ([]DaySpent, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT bucket_date, SUM(points)::float8 FROM town_spend_daily WHERE user_id = $1 GROUP BY bucket_date ORDER BY bucket_date`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []DaySpent
	for rows.Next() {
		var d time.Time
		var sp DaySpent
		if err := rows.Scan(&d, &sp.Points); err != nil {
			return nil, err
		}
		sp.Date = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, shanghai)
		out = append(out, sp)
	}
	return out, rows.Err()
}

// RegionTown is a town as the region sees it.
type RegionTown struct {
	UserID    int64
	PublicID  string
	Seed      int64
	Name      string
	Tier      int
	Condition string
	KeptHomes float64
	X, Y      sql.NullInt64
	Summary   Summary
	Founded   bool
	// DisasterAt is when a disaster last did the town harm.
	DisasterAt sql.NullTime
}

// RegionTowns are every live customer's town.
func (s Store) RegionTowns(ctx context.Context) ([]RegionTown, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT t.user_id, t.public_id::text, t.seed, t.name, t.tier, t.condition, t.kept_homes, t.region_x, t.region_y, t.summary, t.save_gz IS NOT NULL,
		t.disaster_at
		FROM towns t JOIN users u ON u.id = t.user_id AND u.deleted_at IS NULL ORDER BY t.user_id`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []RegionTown
	for rows.Next() {
		var t RegionTown
		var summary []byte
		if err := rows.Scan(&t.UserID, &t.PublicID, &t.Seed, &t.Name, &t.Tier, &t.Condition, &t.KeptHomes, &t.X, &t.Y, &summary, &t.Founded, &t.DisasterAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(summary, &t.Summary)
		out = append(out, t)
	}
	return out, rows.Err()
}

// Place puts a town on the region map.
func (s Store) Place(ctx context.Context, userID int64, x, y int) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE towns SET region_x = $2, region_y = $3 WHERE user_id = $1`, userID, x, y)
	return err
}

// LinkDue says whether `from` may help or trade with `to` again, and claims the turn if so.
func (s Store) LinkDue(ctx context.Context, from, to int64, kind string, every time.Duration) (bool, error) {
	res, err := s.DB.ExecContext(ctx, `INSERT INTO town_region_links (from_user, to_user, kind, at) VALUES ($1, $2, $3, NOW())
		ON CONFLICT (from_user, to_user, kind) DO UPDATE SET at = NOW() WHERE town_region_links.at < NOW() - $4::interval`,
		from, to, kind, fmt.Sprintf("%d seconds", int64(every/time.Second)))
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// AddAid puts a neighbour's grain in a town's granary for the day (Asia/Shanghai), never past the
// day's limit, and returns the points that went in (0 when the limit was already reached).
func (s Store) AddAid(ctx context.Context, userID int64, at time.Time, points, limit float64) (float64, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()
	day := at.In(shanghai).Format("2006-01-02")
	var was float64
	err = tx.QueryRowContext(ctx, `SELECT aid_points::float8 FROM town_aid_daily WHERE user_id = $1 AND bucket_date = $2::date FOR UPDATE`, userID, day).Scan(&was)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	add := math.Round(math.Min(points, limit-was)*1e4) / 1e4
	if add <= 0 {
		return 0, tx.Commit()
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO town_aid_daily (user_id, bucket_date, aid_points) VALUES ($1, $2::date, $3)
		ON CONFLICT (user_id, bucket_date) DO UPDATE SET aid_points = town_aid_daily.aid_points + EXCLUDED.aid_points, updated_at = NOW()`, userID, day, add); err != nil {
		return 0, err
	}
	return add, tx.Commit()
}

// Aid is the grain neighbours have sent a town, by day, oldest first.
func (s Store) Aid(ctx context.Context, userID int64) ([]DayAid, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT bucket_date, aid_points::float8 FROM town_aid_daily WHERE user_id = $1 ORDER BY bucket_date`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []DayAid
	for rows.Next() {
		var d time.Time
		var a DayAid
		if err := rows.Scan(&d, &a.Points); err != nil {
			return nil, err
		}
		a.Date = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, shanghai)
		out = append(out, a)
	}
	return out, rows.Err()
}

// AddGoods queues goods for a town's next advance (negative: goods to send).
func (s Store) AddGoods(ctx context.Context, userID int64, goods map[string]int) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var raw []byte
	if err := tx.QueryRowContext(ctx, `SELECT pending_goods FROM towns WHERE user_id = $1 FOR UPDATE`, userID).Scan(&raw); err != nil {
		return err
	}
	pending := map[string]int{}
	_ = json.Unmarshal(raw, &pending)
	for g, n := range goods {
		pending[g] += n
		if pending[g] == 0 {
			delete(pending, g)
		}
	}
	next, _ := json.Marshal(pending)
	if _, err := tx.ExecContext(ctx, `UPDATE towns SET pending_goods = $2 WHERE user_id = $1`, userID, next); err != nil {
		return err
	}
	return tx.Commit()
}

// SavePicture keeps the picture the customer's own browser drew of their town (private to them).
func (s Store) SavePicture(ctx context.Context, userID int64, picture []byte, contentType string) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE towns SET picture = $2, picture_type = $3, picture_at = NOW() WHERE user_id = $1`, userID, picture, contentType)
	return err
}

// Picture is the kept picture of a customer's town, if any.
func (s Store) Picture(ctx context.Context, userID int64) ([]byte, string, time.Time, error) {
	var picture []byte
	var kind sql.NullString
	var at sql.NullTime
	err := s.read().QueryRowContext(ctx, `SELECT picture, picture_type, picture_at FROM towns WHERE user_id = $1`, userID).Scan(&picture, &kind, &at)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", time.Time{}, nil
	}
	return picture, kind.String, at.Time, err
}

// TryLock takes the ticks' advisory lock on a connection of its own; release returns it.
func (s Store) TryLock(ctx context.Context) (func(), bool, error) {
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return nil, false, err
	}
	var ok bool
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock($1)`, lockKey).Scan(&ok); err != nil || !ok {
		_ = conn.Close()
		return nil, false, err
	}
	return func() {
		_, _ = conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock($1)`, lockKey)
		_ = conn.Close()
	}, true, nil
}

// RegionNews are the latest dealings between neighbours, by town names only.
func (s Store) RegionNews(ctx context.Context, limit int) ([]RegionNews, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT e.at, e.kind, e.data, t.name, t.public_id::text FROM town_events e
		JOIN towns t ON t.user_id = e.user_id
		JOIN users u ON u.id = e.user_id AND u.deleted_at IS NULL
		WHERE e.kind IN ('aidSent', 'tradeSent', 'reliefSent') OR (e.kind = 'barter' AND (e.data->>'initiator')::boolean)
		ORDER BY e.at DESC, e.id DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []RegionNews{}
	for rows.Next() {
		var n RegionNews
		var data []byte
		if err := rows.Scan(&n.At, &n.Kind, &data, &n.From, &n.fromID); err != nil {
			return nil, err
		}
		var d struct {
			To     string  `json:"to"`
			Good   string  `json:"good"`
			Amount float64 `json:"amount"`
			Points float64 `json:"points"`
			Days   float64 `json:"days"`
			ToID   string  `json:"toId"`
			With   string  `json:"with"`
			WithID string  `json:"withId"`
			Gave   struct {
				Good   string  `json:"good"`
				Amount float64 `json:"amount"`
			} `json:"gave"`
			Got struct {
				Good   string  `json:"good"`
				Amount float64 `json:"amount"`
			} `json:"got"`
		}
		_ = json.Unmarshal(data, &d)
		n.To, n.Good, n.Amount, n.toID = d.To, d.Good, d.Amount, d.ToID
		switch n.Kind {
		case "aidSent":
			n.Amount, n.Days = d.Points, d.Days
		case "barter":
			n.To, n.toID, n.Good, n.Amount, n.Got, n.GotAmount = d.With, d.WithID, d.Gave.Good, d.Gave.Amount, d.Got.Good, d.Got.Amount
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

// Relation is how two towns get on.
type Relation struct {
	Score     float64
	Deals     int
	UpdatedAt time.Time
}

func pairOf(a, b int64) (int64, int64) {
	if a < b {
		return a, b
	}
	return b, a
}

// Relations are every pair's relation, by the pair (lower user id first).
func (s Store) Relations(ctx context.Context) (map[[2]int64]Relation, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT a_user, b_user, score, deals, updated_at FROM town_relations`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := map[[2]int64]Relation{}
	for rows.Next() {
		var a, b int64
		var r Relation
		if err := rows.Scan(&a, &b, &r.Score, &r.Deals, &r.UpdatedAt); err != nil {
			return nil, err
		}
		out[[2]int64{a, b}] = r
	}
	return out, rows.Err()
}

// SetRelation stores a pair's relation.
func (s Store) SetRelation(ctx context.Context, a, b int64, r Relation) error {
	lo, hi := pairOf(a, b)
	_, err := s.DB.ExecContext(ctx, `INSERT INTO town_relations (a_user, b_user, score, deals, updated_at) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (a_user, b_user) DO UPDATE SET score = EXCLUDED.score, deals = EXCLUDED.deals, updated_at = EXCLUDED.updated_at`,
		lo, hi, r.Score, r.Deals, r.UpdatedAt)
	return err
}
