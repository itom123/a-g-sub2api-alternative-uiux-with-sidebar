package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// 事件 between towns on a disposable local PostgreSQL (TOWN_TEST_DATABASE_URL); no engine. Every town is synthetic.
// A hostile pair takes the day's raids, every town is handed the pull of its linked towns, the pair's relation moves
// by its ideological day (once), and a severed pair cannot deal.
func TestIdeologyBetweenTowns(t *testing.T) {
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable local PostgreSQL to run 事件 between towns")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = admin.Close() }()
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "town_ideology_" + hex.EncodeToString(suffix)
	_, err = admin.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	defer func() { _, _ = admin.Exec("DROP SCHEMA " + schema + " CASCADE") }()
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	db.SetMaxOpenConns(4)
	_, err = db.Exec(`
CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user', email TEXT NOT NULL DEFAULT '', balance DECIMAL(20,8) NOT NULL DEFAULT 0, total_recharged DECIMAL(20,8) NOT NULL DEFAULT 0, deleted_at TIMESTAMPTZ);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE usage_logs (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
	input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0, cache_creation_tokens INT NOT NULL DEFAULT 0,
	cache_read_tokens INT NOT NULL DEFAULT 0, actual_cost DECIMAL(20,10) NOT NULL DEFAULT 0);`)
	require.NoError(t, err)
	for _, name := range []string{"903_fork_usage_town.sql", "904_fork_town_transfers.sql", "905_fork_town_world.sql", "906_fork_town_commands.sql", "907_fork_town_ideology.sql"} {
		migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", name))
		require.NoError(t, err)
		_, err = db.Exec(string(migration))
		require.NoError(t, err, name)
	}
	migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "907_fork_town_ideology.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err, "907 is repeatable")
	// Orders of the new kinds are stored; any other kind is still refused by the table itself.
	_, err = db.Exec(`INSERT INTO users (id, email) VALUES (99, 'nobody@example.test')`)
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO town_commands (user_id, command_key, kind, payload) VALUES (99, 'order-respond-1', 'respond', '{"respond":{"event":"1:struggle","choice":"mediate"}}')`)
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO town_commands (user_id, command_key, kind, payload) VALUES (99, 'order-strange-1', 'campaign', '{}')`)
	require.Error(t, err)

	// Three towns side by side: 21 hot and 造反, 22 hot and 保守 (badly strained with 21), 23 calm.
	type seedTown struct {
		id                 int64
		x, y               int
		fervour, alignment float64
	}
	towns := []seedTown{{21, 0, 0, 90, 70}, {22, 1, 0, 85, -60}, {23, 0, 1, 20, 10}}
	public := map[int64]string{}
	for i, town := range towns {
		_, err = db.Exec(`INSERT INTO users (id, email) VALUES ($1, $2)`, town.id, fmt.Sprintf("customer-%d@example.test", town.id))
		require.NoError(t, err)
		public[town.id] = fmt.Sprintf("00000000-0000-4000-8000-%012d", town.id)
		summary := fmt.Sprintf(`{"homes": 20, "stock": {"planks": 80}, "ideology": {"fervour": %g, "alignment": %g, "detained": 0, "losses": {"deaths": 0, "detained": 0, "injured": 0, "left": 0}, "today": [{"kind": "rally"}, {"kind": "fighting", "pending": true}]}}`, town.fervour, town.alignment)
		_, err = db.Exec(`INSERT INTO towns (user_id, public_id, seed, stem, name, tier, condition, kept_homes, summary, save_gz, region_x, region_y, caught_up)
			VALUES ($1, $2, $3, $4, $5, 1, 'thriving', 20, $6, $9, $7, $8, TRUE)`,
			town.id, public[town.id], 2000+town.id, fmt.Sprintf("i%d", i), fmt.Sprintf("测试%d村", town.id), summary, town.x, town.y,
			stockSave(t, `{"format":"inkline-town/save","version":12,"world":{"entities":[{"id":1,"components":{"Town/Storage":{},"Town/Inventory":{"cap":200,"stock":{"planks":80}}}}]}}`))
		require.NoError(t, err)
	}
	svc := NewService(db, Config{})
	svc.cfg.Enabled = true
	require.NoError(t, svc.store.SetRelation(context.Background(), 21, 22, Relation{Score: -70, UpdatedAt: time.Now()}))
	// A day the hostile pair clashes on, at noon in Shanghai.
	towns21, towns22 := RegionTown{UserID: 21, PublicID: public[21], Summary: leaningSummary(90, 70)}, RegionTown{UserID: 22, PublicID: public[22], Summary: leaningSummary(85, -60)}
	var day int64
	for d := dayNumber(time.Now()); d < dayNumber(time.Now())+400; d++ {
		if _, _, ok := raidsOn(d, towns21, towns22); ok {
			day = d
			break
		}
	}
	require.NotZero(t, day, "a clash within the year")
	at := dayStart(day).Add(12 * time.Hour)
	svc.now = func() time.Time { return at }
	ctx := context.Background()
	require.NoError(t, svc.RegionTick(ctx))

	inputs := func(id int64) IdeologyInputs {
		var raw []byte
		require.NoError(t, db.QueryRow(`SELECT ideology_inputs FROM towns WHERE user_id=$1`, id).Scan(&raw))
		var in IdeologyInputs
		require.NoError(t, json.Unmarshal(raw, &in))
		return in
	}
	in21, in22, in23 := inputs(21), inputs(22), inputs(23)
	require.Equal(t, day, in21.Day)
	require.Len(t, in21.Raids, 1, "the hostile pair clashes today")
	require.Len(t, in22.Raids, 1)
	require.Contains(t, in21.Raids[0].ID, public[22], "a raid names the town it came from")
	require.Empty(t, in23.Raids, "the calm town takes none")
	require.NotNil(t, in23.Influence)
	require.Equal(t, 2, in23.Influence.Links)
	require.NotNil(t, in21.Influence)
	require.Equal(t, day, in21.Raids[0].Day)
	// The engine is handed them on the day, and the next (a raid written just before midnight), then only the pull.
	influence, raids := ideologyInputs(mustJSON(t, in21), day)
	require.NotNil(t, influence)
	require.Len(t, raids, 1)
	_, raids = ideologyInputs(mustJSON(t, in21), day+1)
	require.Len(t, raids, 1)
	_, raids = ideologyInputs(mustJSON(t, in21), day+2)
	require.Empty(t, raids)

	// The pair's ideological day: pushed further apart, once a day however often the region ticks.
	relations, err := svc.store.Relations(ctx)
	require.NoError(t, err)
	after := relations[[2]int64{21, 22}].Score
	require.Less(t, after, -70.0)
	require.NoError(t, svc.RegionTick(ctx))
	relations, err = svc.store.Relations(ctx)
	require.NoError(t, err)
	require.InDelta(t, after, relations[[2]int64{21, 22}].Score, 1e-6, "once a day")

	// 断交: the severed pair cannot deal; the calm neighbour still can (whatever else it may lack).
	err = svc.SendGift(ctx, 21, public[22], GoodAmount{Good: "planks", Amount: 5}, "gift-to-severed-0001")
	var refused *DealingError
	require.True(t, errors.As(err, &refused), "%v", err)
	require.Equal(t, "severed", refused.Reason)
	err = svc.SendGift(ctx, 21, public[23], GoodAmount{Good: "planks", Amount: 5}, "gift-to-calm-00001")
	if errors.As(err, &refused) {
		require.NotEqual(t, "severed", refused.Reason)
	}
	// The map shows it: leanings by town, the severed and hostile pair.
	region, err := svc.Region(ctx, 21)
	require.NoError(t, err)
	for _, town := range region.Towns {
		require.NotNil(t, town.Leaning, town.ID)
	}
	found := false
	for _, r := range region.Relations {
		if (r.A == public[21] && r.B == public[22]) || (r.A == public[22] && r.B == public[21]) {
			found = true
			require.True(t, r.Severed)
			require.True(t, r.Hostile)
		}
	}
	require.True(t, found)
	for _, town := range region.Towns {
		require.Equal(t, []string{"fighting", "rally"}, town.Events, "today's events on the county map, gravest first")
	}
	// The atlas marks the pairs the campaign set against each other.
	regionTowns, err := svc.store.RegionTowns(ctx)
	require.NoError(t, err)
	conflicts, err := svc.atlasConflicts(ctx, regionTowns)
	require.NoError(t, err)
	require.Len(t, conflicts, 1)
	require.True(t, conflicts[0].Severed && conflicts[0].Hostile)
	require.ElementsMatch(t, []string{public[21], public[22]}, []string{conflicts[0].A, conflicts[0].B})
	ns, err := svc.neighbours(ctx, 21)
	require.NoError(t, err)
	for _, n := range ns {
		require.Equal(t, n.ID == public[22], n.Severed, n.ID)
	}

	// No engine here, so no town has been handed its raid: a later tick keeps it, and so does the next day's first
	// tick (when the pair no longer clashes), until the town has had it.
	svc.now = func() time.Time { return at.Add(time.Hour) }
	require.NoError(t, svc.RegionTick(ctx))
	require.Equal(t, in21.Raids, inputs(21).Raids)
	require.NoError(t, svc.store.SetRelation(ctx, 21, 22, Relation{Score: 10, UpdatedAt: at.Add(time.Hour)}))
	svc.now = func() time.Time { return dayStart(day + 1).Add(time.Minute) }
	require.NoError(t, svc.RegionTick(ctx))
	next := inputs(21)
	require.Equal(t, day+1, next.Day)
	require.Equal(t, in21.Raids, next.Raids, "yesterday's raid not yet handed stays")
}

func mustJSON(t *testing.T, v any) json.RawMessage {
	t.Helper()
	b, err := json.Marshal(v)
	require.NoError(t, err)
	return b
}
