package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// 武斗 reaching a settled, idle town, on a disposable local PostgreSQL (TOWN_TEST_DATABASE_URL) with the real engine
// (Node.js, TOWN_NODE). The release review of stage 21 found that a raid the region stored waited for the town's next
// hour or new usage, and that one stored just before midnight was then dropped as yesterday's. Here:
//   - an idle, caught-up town goes to the engine for a new raid on the next tick, the service's clock standing still
//     and no usage arriving, and takes it in once;
//   - the region writing the same inputs again does not send the town back, and the engine called again for another
//     reason does not take the raid again;
//   - a raid the region stores while an advance is committing is kept, and the town goes back for it;
//   - a raid stored just before midnight is taken in after it, once, whatever the region writes on the new day.
//   - more than the former 32-raid memory limit are acknowledged and survive a forced reload, without redispatch.
func TestRaidsReachIdleTownsOnce(t *testing.T) {
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable local PostgreSQL to run raid dispatch")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = admin.Close() }()
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "town_raids_" + hex.EncodeToString(suffix)
	_, err = admin.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	defer func() { _, _ = admin.Exec("DROP SCHEMA " + schema + " CASCADE") }()
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	db.SetMaxOpenConns(8)
	_, err = db.Exec(`
CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user', email TEXT NOT NULL DEFAULT '', balance DECIMAL(20,8) NOT NULL DEFAULT 0, total_recharged DECIMAL(20,8) NOT NULL DEFAULT 0, deleted_at TIMESTAMPTZ);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE usage_logs (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
	input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0, cache_creation_tokens INT NOT NULL DEFAULT 0,
	cache_read_tokens INT NOT NULL DEFAULT 0, actual_cost DECIMAL(20,10) NOT NULL DEFAULT 0);
INSERT INTO users (id, balance, total_recharged) VALUES (1, 15, 60);
INSERT INTO settings VALUES ('SUBSCRIPTION_USD_TO_CNY_RATE', '7');`)
	require.NoError(t, err)
	for _, name := range []string{"903_fork_usage_town.sql", "904_fork_town_transfers.sql", "905_fork_town_world.sql", "906_fork_town_commands.sql", "907_fork_town_ideology.sql"} {
		migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", name))
		require.NoError(t, err)
		_, err = db.Exec(string(migration))
		require.NoError(t, err, name)
	}
	real := time.Now()
	_, err = db.Exec(`INSERT INTO usage_logs (user_id, created_at, input_tokens, output_tokens, cache_read_tokens, actual_cost) VALUES
		(1, $1, 1000, 200, 5000, 20), (1, $2, 500, 100, 0, 10)`, real.Add(-96*time.Hour), real.Add(-72*time.Hour))
	require.NoError(t, err)

	svc := NewService(db, Config{Enabled: true, Secret: []byte("test"), NodePath: os.Getenv("TOWN_NODE"), TickBudget: 3 * time.Minute})
	if svc.engine == nil {
		t.Skip("Node.js not found; set TOWN_NODE")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	// The service's clock stands still unless moved here (the database's runs on): noon yesterday in Shanghai, then
	// just either side of last midnight, so it is never ahead of the database's.
	var mu sync.Mutex
	day := dayNumber(real) - 1
	clock := dayStart(day).Add(12 * time.Hour)
	svc.now = func() time.Time { mu.Lock(); defer mu.Unlock(); return clock }
	setClock := func(at time.Time) { mu.Lock(); clock = at; mu.Unlock() }

	const user = int64(1)
	tick := func() { require.NoError(t, svc.Tick(ctx)) }
	candidate := func() bool {
		ids, err := svc.store.Candidates(ctx, 500, svc.ladder.EngineVersion, svc.today())
		require.NoError(t, err)
		for _, id := range ids {
			if id == user {
				return true
			}
		}
		return false
	}
	needs := func() bool {
		st, err := svc.state(ctx, user)
		require.NoError(t, err)
		return svc.needsEngine(st)
	}
	version := func() int64 {
		var v int64
		require.NoError(t, db.QueryRowContext(ctx, `SELECT version FROM towns WHERE user_id=$1`, user).Scan(&v))
		return v
	}
	summary := func() Summary {
		var raw []byte
		require.NoError(t, db.QueryRowContext(ctx, `SELECT summary FROM towns WHERE user_id=$1`, user).Scan(&raw))
		var s Summary
		require.NoError(t, json.Unmarshal(raw, &s))
		require.NotNil(t, s.Ideology)
		return s
	}
	stored := func() json.RawMessage {
		var raw []byte
		require.NoError(t, db.QueryRowContext(ctx, `SELECT ideology_inputs FROM towns WHERE user_id=$1`, user).Scan(&raw))
		return raw
	}
	storedRaids := func() []string {
		var in IdeologyInputs
		require.NoError(t, json.Unmarshal(stored(), &in))
		var ids []string
		for _, r := range in.Raids {
			ids = append(ids, r.ID)
		}
		return ids
	}
	// taken are the journal's lines for a raid taken in (the engine's ids end with the region's).
	taken := func(raid string) []string {
		rows, err := db.QueryContext(ctx, `SELECT data->'event'->>'id' FROM town_events WHERE user_id=$1 AND kind='campaign' AND data->'event'->>'kind'='fighting' ORDER BY id`, user)
		require.NoError(t, err)
		defer func() { _ = rows.Close() }()
		var out []string
		for rows.Next() {
			var id string
			require.NoError(t, rows.Scan(&id))
			if strings.HasSuffix(id, ":raid:"+raid) {
				out = append(out, id)
			}
		}
		require.NoError(t, rows.Err())
		return out
	}
	// settle runs the engine until the town owes nothing, as the ticks would.
	settle := func() {
		for i := 0; i < 40 && (needs() || candidate()); i++ {
			_, err := svc.Advance(ctx, user)
			require.NoError(t, err)
		}
		require.False(t, needs(), "settled")
		require.False(t, candidate(), "and idle")
	}
	raidFrom := func(d int64, n int) string { return fmt.Sprintf("%d:00000000-0000-4000-8000-%012d", d, n) }

	// Founded and settled at noon: idle.
	tick()
	settle()
	before := version()
	require.Equal(t, before, func() int64 { tick(); return version() }(), "control: an idle town is left alone")

	// 1. The region stores a raid for it today. The next tick sends it to the engine (no hour has passed, no usage has
	// come), and it takes the raid in, once.
	raidA := raidFrom(day, 2)
	inputsA := IdeologyInputs{Day: day, Influence: &Influence{Alignment: -40, Fervour: 70, Links: 1}, Raids: []Raid{{ID: raidA, Severity: 0.7, Day: day}}}
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, inputsA))
	require.True(t, candidate(), "a candidate for the raid")
	require.True(t, needs())
	tick()
	require.Greater(t, version(), before, "the engine ran")
	require.Equal(t, []string{fmt.Sprintf("%d:raid:%s", day, raidA)}, taken(raidA), "the raid taken in")
	require.Contains(t, summary().Ideology.Raided, raidA)
	require.False(t, candidate())
	require.False(t, needs())

	// 2. The region writes the same inputs again: nothing changes and no engine runs. Sent to the engine for another
	// reason, the raid still stored, the town does not take it again.
	after := version()
	was := stored()
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, inputsA))
	require.JSONEq(t, string(was), string(stored()))
	for i := 0; i < 3; i++ {
		tick()
	}
	require.Equal(t, after, version(), "no work keeps spinning")
	require.NoError(t, svc.store.Stale(ctx, user))
	tick()
	require.Greater(t, version(), after, "the engine ran for the other reason")
	require.Len(t, taken(raidA), 1, "the raid is not taken twice")
	require.False(t, candidate())

	// 3. A raid is handed to an advance; while that advance waits to commit (the settlement lock held here), the
	// region's next tick stores another raid and no longer draws the first. Neither is lost: the advance commits the
	// first, the second stays stored, and the town goes back for it.
	raidB, raidC := raidFrom(day, 3), raidFrom(day, 4)
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, IdeologyInputs{Day: day, Raids: []Raid{{ID: raidB, Severity: 0.6, Day: day}}}))
	lock, err := db.Conn(ctx)
	require.NoError(t, err)
	defer func() { _ = lock.Close() }()
	_, err = lock.ExecContext(ctx, `SELECT pg_advisory_lock($1)`, townSettlementLock)
	require.NoError(t, err)
	done := make(chan error, 1)
	go func() {
		_, err := svc.Advance(ctx, user)
		done <- err
	}()
	require.Eventually(t, func() bool {
		var waiting int
		return db.QueryRowContext(ctx, `SELECT COUNT(*) FROM pg_locks WHERE locktype='advisory' AND NOT granted`).Scan(&waiting) == nil && waiting > 0
	}, 3*time.Minute, 20*time.Millisecond, "the advance has run the engine and waits to commit")
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, IdeologyInputs{Day: day, Raids: []Raid{{ID: raidC, Severity: 0.5, Day: day}}}))
	_, err = lock.ExecContext(ctx, `SELECT pg_advisory_unlock($1)`, townSettlementLock)
	require.NoError(t, err)
	require.NoError(t, <-done)
	require.Len(t, taken(raidB), 1, "the advance took in the raid it was handed")
	require.Empty(t, taken(raidC), "not the one stored meanwhile")
	require.ElementsMatch(t, []string{raidB, raidC}, storedRaids(), "the commit erased nothing; the first was kept while not yet handed")
	require.Contains(t, summary().Ideology.Raided, raidB)
	require.True(t, candidate(), "the town goes back for the second")
	require.True(t, needs())
	tick()
	require.Len(t, taken(raidC), 1)
	require.Len(t, taken(raidB), 1, "and takes the first no more")
	require.False(t, candidate())

	// 4. At 23:59 the town is settled and idle; at 23:59:50 a raid is stored, and no tick runs before midnight. After
	// midnight the engine is still handed it and the town is sent for it; the region's first tick of the new day draws
	// no raid for it, and it stays all the same. It is taken in once, on the new day.
	setClock(dayStart(day + 1).Add(-time.Minute))
	settle()
	raidD := raidFrom(day, 5)
	setClock(dayStart(day + 1).Add(-10 * time.Second))
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, IdeologyInputs{Day: day, Raids: []Raid{{ID: raidD, Severity: 0.8, Day: day}}}))
	setClock(dayStart(day + 1).Add(30 * time.Second))
	_, handed := ideologyInputs(stored(), day+1)
	require.Equal(t, []Raid{{ID: raidD, Severity: 0.8, Day: day}}, handed, "yesterday's raid is still handed after midnight")
	require.True(t, candidate(), "the town is sent for it")
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, IdeologyInputs{Day: day + 1, Influence: &Influence{Alignment: -20, Fervour: 50, Links: 1}}))
	require.Equal(t, []string{raidD}, storedRaids(), "the new day's inputs keep it")
	tick()
	require.Equal(t, []string{fmt.Sprintf("%d:raid:%s", day+1, raidD)}, taken(raidD), "taken in once, on the new day")
	require.Contains(t, summary().Ideology.Raided, raidD)
	require.False(t, candidate())
	tick()
	require.Len(t, taken(raidD), 1)
	for _, raid := range []string{raidA, raidB, raidC} {
		require.Len(t, taken(raid), 1, "nothing of the day before taken again after midnight: %s", raid)
	}

	// 5. A hub may owe more than the old 32 notes across the two-day window. No-force raids must also be
	// acknowledged: evicting one while the service still hands it would keep this idle town spinning.
	hub := IdeologyInputs{Day: day + 1}
	for i := 0; i < 40; i++ {
		hub.Raids = append(hub.Raids, Raid{ID: raidFrom(day+1, 100+i), Severity: 0, Day: day + 1})
	}
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, hub))
	require.True(t, candidate(), "all unhanded hub inputs need an acknowledgement")
	require.True(t, needs())
	tick()
	for _, r := range hub.Raids {
		require.Contains(t, summary().Ideology.Raided, r.ID, "no live note is evicted beyond the former limit")
		require.Empty(t, taken(r.ID), "zero force must not manufacture a fighting event")
	}
	require.False(t, candidate(), "forty acknowledged notes do not cause redispatch")
	require.False(t, needs())
	last := version()
	require.NoError(t, svc.store.SetIdeologyInputs(ctx, user, hub))
	for i := 0; i < 3; i++ {
		tick()
	}
	require.Equal(t, last, version(), "repeated hub inputs do not spin the engine")
	require.NoError(t, svc.store.Stale(ctx, user))
	tick()
	for _, r := range hub.Raids {
		require.Contains(t, summary().Ideology.Raided, r.ID, "the compiled save reload retains all forty notes")
	}
	require.False(t, candidate())
	require.False(t, needs())
}
