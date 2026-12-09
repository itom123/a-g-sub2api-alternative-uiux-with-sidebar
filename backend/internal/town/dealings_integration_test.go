package town

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// Requires a disposable local PostgreSQL (TOWN_TEST_DATABASE_URL), as TestTownEndToEnd does; no engine.
// Every town is synthetic: made-up names, seeds and stores, never a real customer's.
func TestDealingsEndToEnd(t *testing.T) {
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable local PostgreSQL to run the dealings end to end")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = admin.Close() }()
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "town_dealings_" + hex.EncodeToString(suffix)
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
	migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "903_fork_usage_town.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "904_fork_town_transfers.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "905_fork_town_world.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err, "the additive settlement migration is repeatable")
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "906_fork_town_commands.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "907_fork_town_ideology.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)

	// Two clusters of four towns: 11, 12, 13 and 18 near the origin; 14, 16, 17 and 19 far off. Town 11 has
	// a full public fund; 12 is hungry; 13 and 18 are thriving traders; 14 is no neighbour of 11's.
	type seedTown struct {
		id        int64
		x, y      int
		condition string
		kept      float64
		stock     string
	}
	towns := []seedTown{
		{11, 0, 0, "thriving", 20, `{"planks": 50, "fish": 30, "wool": 2}`},
		{12, 1, 0, "hungry", 10, `{"fish": 1}`},
		{13, 0, 1, "thriving", 20, `{"wool": 40, "fish": 0}`},
		{18, 1, 1, "thriving", 20, `{"stone": 70}`},
		{14, 40, 40, "thriving", 20, `{"planks": 90}`},
		{16, 41, 40, "thriving", 20, `{}`},
		{17, 40, 41, "thriving", 20, `{}`},
		{19, 41, 41, "thriving", 20, `{}`},
	}
	_, err = db.Exec(`INSERT INTO users (id, role, email) VALUES (15, 'admin', 'overseer@example.test')`)
	require.NoError(t, err)
	public := map[int64]string{}
	for i, town := range towns {
		_, err = db.Exec(`INSERT INTO users (id, email) VALUES ($1, $2)`, town.id, fmt.Sprintf("customer-%d@example.test", town.id))
		require.NoError(t, err)
		public[town.id] = fmt.Sprintf("00000000-0000-4000-8000-%012d", town.id)
		_, err = db.Exec(`INSERT INTO towns (user_id, public_id, seed, stem, name, tier, condition, kept_homes, summary, save_gz, region_x, region_y, caught_up)
			VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $8, $11, $9, $10, TRUE)`,
			town.id, public[town.id], 1000+town.id, fmt.Sprintf("t%d", i), fmt.Sprintf("测试%d庄", town.id), town.condition, town.kept,
			fmt.Sprintf(`{"homes": 20, "stock": %s}`, town.stock), town.x, town.y,
			stockSave(t, fmt.Sprintf(`{"format":"inkline-town/save","version":12,"world":{"entities":[{"id":1,"components":{"Town/Storage":{},"Town/Inventory":{"cap":200,"stock":%s}}}]}}`, town.stock)))
		require.NoError(t, err)
	}
	// Town 11's customer used AG steadily for two months: its granary is full and its fund has points.
	for d := 1; d <= 60; d++ {
		_, err = db.Exec(`INSERT INTO town_usage_daily (user_id, bucket_date, requests, actual_cost_cny) VALUES (11, (NOW() AT TIME ZONE 'Asia/Shanghai')::date - $1::int, 50, 400)`, d)
		require.NoError(t, err)
	}

	svc := NewService(db, Config{})
	svc.cfg.Enabled = true
	gin.SetMode(gin.TestMode)
	as := func(user int64) http.Handler {
		h := NewHandler(svc, func(*gin.Context) (int64, bool) { return user, true }, func(*gin.Context) bool { return user == 15 })
		r := gin.New()
		h.Register(r.Group("/town"))
		return r
	}
	type reply struct {
		Code     int               `json:"code"`
		Reason   string            `json:"reason"`
		Metadata map[string]string `json:"metadata"`
		Data     DealingsView      `json:"data"`
	}
	requestNumber := 0
	call := func(user int64, method, path, body string) (int, reply, string) {
		w := httptest.NewRecorder()
		var reader *strings.Reader
		if body == "" {
			reader = strings.NewReader("")
		} else {
			reader = strings.NewReader(body)
		}
		req := httptest.NewRequest(method, path, reader)
		req.Header.Set("Content-Type", "application/json")
		requestNumber++
		req.Header.Set("Idempotency-Key", fmt.Sprintf("dealings-end-to-end-%06d", requestNumber))
		as(user).ServeHTTP(w, req)
		var out reply
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return w.Code, out, w.Body.String()
	}
	neighbour := func(v DealingsView, id int64) DealingNeighbour {
		for _, n := range v.Neighbours {
			if n.ID == public[id] {
				return n
			}
		}
		t.Fatalf("town %d is not among the neighbours", id)
		return DealingNeighbour{}
	}
	pending := func(id int64) map[string]int {
		out := map[string]int{}
		rows, err := db.Query(`SELECT good,SUM(amount-delivered) FROM town_transfer_deliveries WHERE user_id=$1 AND delivered<amount GROUP BY good`, id)
		require.NoError(t, err)
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var good string
			var n int
			require.NoError(t, rows.Scan(&good, &n))
			out[good] = n
		}
		require.NoError(t, rows.Err())
		return out
	}
	events := func(id int64, kind string) []map[string]any {
		rows, err := db.Query(`SELECT data FROM town_events WHERE user_id = $1 AND kind = $2 ORDER BY id`, id, kind)
		require.NoError(t, err)
		defer func() { _ = rows.Close() }()
		var out []map[string]any
		for rows.Next() {
			var raw []byte
			require.NoError(t, rows.Scan(&raw))
			var d map[string]any
			require.NoError(t, json.Unmarshal(raw, &d))
			out = append(out, d)
		}
		return out
	}

	// The panel: town 11's fund, its goods, its three neighbours and what it can do with each.
	code, panel, raw := call(11, "GET", "/town/dealings", "")
	require.Equal(t, http.StatusOK, code, raw)
	require.True(t, panel.Data.Ready)
	require.Greater(t, panel.Data.Fund, 0.0, "two months of use fill the public fund")
	require.Equal(t, map[string]int{"planks": 50, "fish": 30, "wool": 2}, panel.Data.Stock)
	require.Len(t, panel.Data.Neighbours, 3)
	hungry := neighbour(panel.Data, 12)
	require.True(t, hungry.Aid.Can, "a hungry neighbour can be sent grain")
	require.Greater(t, hungry.Aid.Days, 0.0)
	require.Contains(t, hungry.Short, "fish")
	require.Equal(t, "notNeeded", neighbour(panel.Data, 13).Aid.Why, "a thriving neighbour needs none")
	require.Contains(t, neighbour(panel.Data, 18).Spare, "stone")
	for _, private := range []string{"example.test", "customer-", `"user`, "balance"} {
		require.NotContains(t, raw, private, "the panel names towns, never customers")
	}

	// Grain for the hungry neighbour, from the fund: once a day per pair.
	code, _, raw = call(11, "POST", "/town/dealings/aid", `{"to": "`+public[12]+`", "days": 0.5}`)
	require.Equal(t, http.StatusOK, code, raw)
	var aid, spent float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(aid_points), 0)::float8 FROM town_aid_daily WHERE user_id = 12`).Scan(&aid))
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(points), 0)::float8 FROM town_spend_daily WHERE user_id = 11 AND kind = 'aid'`).Scan(&spent))
	require.Greater(t, aid, 0.0)
	require.InDelta(t, aid, spent, 1e-6, "the grain is drawn from the sender's fund, point for point")
	require.Equal(t, true, events(12, "aidReceived")[0]["chosen"])
	require.Equal(t, public[11], events(12, "aidReceived")[0]["fromId"])
	code, again, _ := call(11, "POST", "/town/dealings/aid", `{"to": "`+public[12]+`"}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "waiting", again.Reason)
	require.NotEmpty(t, again.Metadata["next"], "a refusal to wait says until when")
	code, refused, _ := call(11, "POST", "/town/dealings/aid", `{"to": "`+public[13]+`"}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "notNeeded", refused.Reason)
	code, refused, _ = call(11, "POST", "/town/dealings/gift", `{"to": "`+public[14]+`", "good": "planks", "amount": 3}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "notNeighbour", refused.Reason, "only towns linked on the map deal with each other")

	// A gift of planks: promised out of 11's store, into 13's, at their next engine calls.
	code, refused, _ = call(11, "POST", "/town/dealings/gift", `{"to": "`+public[13]+`", "good": "planks", "amount": 11}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "badAmount", refused.Reason)
	code, refused, _ = call(11, "POST", "/town/dealings/gift", `{"to": "`+public[13]+`", "good": "coins", "amount": 1}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "badGood", refused.Reason)
	code, panel, raw = call(11, "POST", "/town/dealings/gift", `{"to": "`+public[13]+`", "good": "planks", "amount": 10}`)
	require.Equal(t, http.StatusOK, code, raw)
	require.Equal(t, 40, panel.Data.Stock["planks"], "goods promised out are no longer dealt")
	require.Empty(t, pending(11), "the gift left actual saved stock; it is not a future negative debit")
	require.Equal(t, map[string]int{"planks": 10}, pending(13))
	require.Equal(t, "waiting", neighbour(panel.Data, 13).Gift.Why)

	// A barter 11 offers 13: nothing moves until 13 accepts; the first answer settles it.
	code, panel, raw = call(11, "POST", "/town/dealings/offers", `{"to": "`+public[13]+`", "give": {"good": "fish", "amount": 10}, "want": {"good": "wool", "amount": 8}}`)
	require.Equal(t, http.StatusOK, code, raw)
	require.Len(t, panel.Data.Offers, 1)
	require.False(t, panel.Data.Offers[0].Incoming)
	offer := panel.Data.Offers[0].ID
	require.Empty(t, pending(11), "a reserved offer has no incoming goods before acceptance")
	require.Equal(t, 20, panel.Data.Stock["fish"], "the offered fish is already held outside the sender's warehouses")
	code, theirs, _ := call(13, "GET", "/town/dealings", "")
	require.Equal(t, http.StatusOK, code)
	require.Len(t, theirs.Data.Offers, 1)
	require.True(t, theirs.Data.Offers[0].Incoming)
	require.Equal(t, public[11], theirs.Data.Offers[0].WithID)
	code, refused, _ = call(12, "POST", "/town/dealings/offers/"+offer+"/accept", "")
	require.Equal(t, http.StatusConflict, code, "only the town offered it can accept it")
	require.Equal(t, "noOffer", refused.Reason)
	code, _, raw = call(13, "POST", "/town/dealings/offers/"+offer+"/accept", "")
	require.Equal(t, http.StatusOK, code, raw)
	require.Equal(t, map[string]int{"wool": 8}, pending(11))
	require.Equal(t, map[string]int{"planks": 10, "fish": 10}, pending(13))
	require.Equal(t, true, events(11, "barter")[0]["initiator"])
	require.Equal(t, false, events(13, "barter")[0]["initiator"])
	code, refused, _ = call(13, "POST", "/town/dealings/offers/"+offer+"/accept", "")
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "settled", refused.Reason, "a barter is settled once")
	code, refused, _ = call(11, "POST", "/town/dealings/offers/"+offer+"/withdraw", "")
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "settled", refused.Reason)
	code, panel, _ = call(11, "GET", "/town/dealings", "")
	require.Equal(t, http.StatusOK, code)
	require.Empty(t, panel.Data.Offers, "a settled barter is no longer open")
	require.Equal(t, "waiting", neighbour(panel.Data, 13).Offer.Why, "one offer a day per pair")
	var score float64
	require.NoError(t, db.QueryRow(`SELECT score FROM town_relations WHERE a_user = 11 AND b_user = 13`).Scan(&score))
	require.InDelta(t, giftGain+barterGain, score, 0.1, "the gift and the barter warmed the relation")

	// An offer 18 declines; one that ran out of time; and news of it all on the region map, by town names only.
	code, panel, raw = call(11, "POST", "/town/dealings/offers", `{"to": "`+public[18]+`", "give": {"good": "planks", "amount": 20}, "want": {"good": "stone", "amount": 20}}`)
	require.Equal(t, http.StatusOK, code, raw)
	declined := panel.Data.Offers[0].ID
	code, _, raw = call(18, "POST", "/town/dealings/offers/"+declined+"/decline", "")
	require.Equal(t, http.StatusOK, code, raw)
	require.Equal(t, public[18], events(11, "offerDeclined")[0]["withId"])
	require.Equal(t, map[string]int{"planks": 20, "wool": 8}, pending(11), "a declined offer queues the held goods back, without inventing stock")
	code, panel, raw = call(18, "POST", "/town/dealings/offers", `{"to":"`+public[11]+`","give":{"good":"stone","amount":1},"want":{"good":"fish","amount":1}}`)
	require.Equal(t, http.StatusOK, code, raw)
	expired := panel.Data.Offers[0].ID
	_, err = db.Exec(`UPDATE town_transfers SET expires_at=NOW()-INTERVAL '1 hour' WHERE id=$1`, expired)
	require.NoError(t, err)
	code, refused, _ = call(11, "POST", "/town/dealings/offers/"+expired+"/accept", "")
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "expired", refused.Reason)
	region, err := svc.Region(t.Context(), 14)
	require.NoError(t, err)
	kinds := map[string]bool{}
	for _, n := range region.News {
		kinds[n.Kind] = true
		require.False(t, n.FromMine || n.ToMine, "town 14 was in none of it")
	}
	require.True(t, kinds["aidSent"] && kinds["tradeSent"] && kinds["barter"], "the region hears of the dealings: %v", kinds)

	// Administrators play too (since 8 December 2026); one without a town yet is refused as any account
	// without a town is, and nothing moves.
	code, _, _ = call(15, "POST", "/town/dealings/gift", `{"to": "`+public[13]+`", "good": "planks", "amount": 1}`)
	require.Equal(t, http.StatusConflict, code)
	// Nothing touched anyone's points or balance.
	var points float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(points), 0) FROM towns`).Scan(&points))
	require.Zero(t, points)
	var balances float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(balance), 0) FROM users`).Scan(&balances))
	require.Zero(t, balances)
}
