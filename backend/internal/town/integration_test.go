package town

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// Requires a disposable local PostgreSQL (TOWN_TEST_DATABASE_URL) and Node.js; no production
// database is ever opened. Runs in a schema of its own, removed at exit.
func TestTownEndToEnd(t *testing.T) {
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable local PostgreSQL to run the town end to end")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = admin.Close() }()
	suffix := make([]byte, 6)
	_, _ = rand.Read(suffix)
	schema := "town_test_" + hex.EncodeToString(suffix)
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

	// Just enough of AG's schema: users, settings and usage_logs.
	_, err = db.Exec(`
CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user', email TEXT NOT NULL DEFAULT '', balance DECIMAL(20,8) NOT NULL DEFAULT 0, total_recharged DECIMAL(20,8) NOT NULL DEFAULT 0, deleted_at TIMESTAMPTZ);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE usage_logs (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
	input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0, cache_creation_tokens INT NOT NULL DEFAULT 0,
	cache_read_tokens INT NOT NULL DEFAULT 0, actual_cost DECIMAL(20,10) NOT NULL DEFAULT 0);
INSERT INTO users (id, balance, total_recharged) VALUES (1, 15, 60), (2, 0, 0), (3, 0, 0), (4, 1, 10);
INSERT INTO users (id, role, email) VALUES (5, 'admin', 'admin@example.test');
INSERT INTO settings VALUES ('SUBSCRIPTION_USD_TO_CNY_RATE', '7');`)
	require.NoError(t, err)
	migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "903_fork_usage_town.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err, "the migration can run twice")
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "904_fork_town_transfers.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "905_fork_town_world.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "906_fork_town_commands.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	migration, err = os.ReadFile(filepath.Join("..", "..", "migrations", "907_fork_town_ideology.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err, "the commands migration can run twice")

	// Customer 1 used AG on two days a few days ago. Customer 2 used it once, 150 days ago: a day of
	// use fills a hamlet's granary for 120 days, so it has gone without for about 30. Customer 3 never
	// has. Customer 4 used it well over a year ago, then yesterday: back after its town had all but
	// died. One row is too fresh for the ledger yet.
	now := time.Now()
	_, err = db.Exec(`INSERT INTO usage_logs (user_id, created_at, input_tokens, output_tokens, cache_read_tokens, actual_cost) VALUES
		(1, $1, 1000, 200, 5000, 20), (1, $2, 500, 100, 0, 10), (2, $3, 10, 10, 0, 1),
		(4, $5, 10, 10, 0, 4), (4, $6, 10, 10, 0, 1), (1, $4, 1, 1, 0, 1000)`,
		now.Add(-72*time.Hour), now.Add(-48*time.Hour), now.Add(-150*24*time.Hour), now, now.Add(-420*24*time.Hour), now.Add(-24*time.Hour))
	require.NoError(t, err)

	// Switched off (TOWN_ENABLED unset), the town touches nothing but its own migration: no ledger,
	// no towns, no journal, no Node, and every route answers as off.
	off := NewService(db, Config{Secret: []byte("test")})
	require.False(t, off.Enabled())
	require.Nil(t, off.engine, "no Node is looked for")
	off.Start()
	offCtx := context.Background()
	require.NoError(t, off.Tick(offCtx))
	require.NoError(t, off.RegionTick(offCtx))
	offTown, err := off.MyTown(offCtx, 1)
	require.NoError(t, err)
	require.False(t, offTown.Enabled)
	offState, err := off.State(offCtx, 1)
	require.NoError(t, err)
	require.Equal(t, StateView{}, offState)
	offRegion, err := off.Region(offCtx, 1)
	require.NoError(t, err)
	require.False(t, offRegion.Enabled)
	require.Empty(t, offRegion.Towns)
	offSave, _, err := off.Save(offCtx, 1)
	require.NoError(t, err)
	require.Empty(t, offSave)
	{
		gin.SetMode(gin.TestMode)
		r := gin.New()
		NewHandler(off, func(*gin.Context) (int64, bool) { return 1, true }).Register(r.Group("/api/v1/town"))
		req := httptest.NewRequest(http.MethodPut, "/api/v1/town/picture", bytes.NewReader([]byte{0xff, 0xd8, 0xff, 0xe0}))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusNotFound, rec.Code, "no picture is kept while off")
	}
	off.Stop()
	for table, want := range map[string]int{"towns": 0, "town_usage_daily": 0, "town_events": 0, "town_region_links": 0, "town_aid_daily": 0, "town_spend_daily": 0, "town_relations": 0} {
		var n int
		require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM "+table).Scan(&n))
		require.Equal(t, want, n, "nothing written to %s while off", table)
	}
	var offWatermark int64
	require.NoError(t, db.QueryRow(`SELECT last_usage_log_id FROM town_ledger_state`).Scan(&offWatermark))
	require.Zero(t, offWatermark, "no backfill while off")

	svc := NewService(db, Config{Enabled: true, Secret: []byte("test"), NodePath: os.Getenv("TOWN_NODE"), TickBudget: 3 * time.Minute})
	require.True(t, svc.Enabled())
	if svc.engine == nil {
		t.Skip("Node.js not found; set TOWN_NODE")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	require.NoError(t, svc.Tick(ctx))

	spend, err := svc.store.SpendCNY(ctx, 1)
	require.NoError(t, err)
	require.InDelta(t, 210, spend, 1e-6, "two days at ¥7 per dollar; the fresh row waits")
	var watermark int64
	require.NoError(t, db.QueryRow(`SELECT last_usage_log_id FROM town_ledger_state`).Scan(&watermark))
	require.Equal(t, int64(5), watermark, "up to the last row old enough")

	one, err := svc.MyTown(ctx, 1)
	require.NoError(t, err)
	require.True(t, one.Ready)
	if one.CatchingUp {
		// Only because its official has a huddle to hold (the weather can leave crops slow to grow).
		st, err := svc.state(ctx, 1)
		require.NoError(t, err)
		require.True(t, svc.councilDue(st), "caught up, but for a huddle")
	}
	require.Equal(t, 1, one.Tier.Index)
	require.Equal(t, "thriving", one.Condition)
	require.NotEmpty(t, one.Name)
	require.Greater(t, one.Provisions.Treasury, 0.0, "what the granary cannot hold goes to the public fund")
	require.Greater(t, one.Provisions.DaysLeft, 100.0, "two days of use feed the town for months")
	require.Equal(t, 1.0, one.Provisions.Vitality)
	require.Greater(t, one.Provisions.Granary, 0.0)
	require.InDelta(t, one.Provisions.GranaryCap, 120*one.Provisions.UpkeepPerDay, 1e-3, "the granary holds 120 days of a whole town's upkeep")
	require.Greater(t, one.Points, 2*svc.ladder.Points.ActiveDay, "two days of use, each worth more than a bare visit")
	require.Zero(t, one.PointsToday, "nothing used today (today's row is too fresh for the ledger)")
	raw, _ := json.Marshal(one)
	require.NotContains(t, string(raw), "spendCny", "the town page carries no yuan of use")
	require.NotContains(t, string(raw), "vault", "nor the 金库")

	// A huddle (碰头会) when one is due: held once, paid from the fund, and not again for hours.
	if st, err := svc.state(ctx, 1); err == nil && svc.councilDue(st) {
		_, err := svc.Advance(ctx, 1)
		require.NoError(t, err)
		var councilAt sql.NullTime
		require.NoError(t, db.QueryRow(`SELECT council_at FROM towns WHERE user_id = 1`).Scan(&councilAt))
		require.True(t, councilAt.Valid)
		again, err := svc.state(ctx, 1)
		require.NoError(t, err)
		require.False(t, svc.councilDue(again), "not again within hours")
		require.LessOrEqual(t, again.up.Spent30, st.up.Purse+1e-4, "never more than the fund held")
		settled, err := svc.MyTown(ctx, 1)
		require.NoError(t, err)
		require.False(t, settled.CatchingUp, "nothing owed after the huddle")
	}
	require.Greater(t, one.Provisions.SustainableShare, 1.0)
	require.NotEmpty(t, one.Journal)
	require.Equal(t, Credit, one.Credit)
	// The weather where it lies, today and tomorrow, and its official.
	today := dayNumber(time.Now())
	require.NotNil(t, one.Weather)
	require.Equal(t, today, one.Weather.Today.Day)
	require.Equal(t, today+1, one.Weather.Tomorrow.Day)
	require.Contains(t, svc.ladder.Weather.Skies, one.Weather.Today.Sky)
	require.NotNil(t, one.Official)
	official, _ := svc.ladder.Official(svc.SeedOf(1), one.Tier.Index, today)
	require.Equal(t, official.ID, one.Official.Temperament)
	require.NotEmpty(t, one.Official.ZH)
	require.Less(t, one.Official.Since, one.Official.Until)
	began := false
	for _, e := range one.Journal {
		if e.Kind == "termBegan" {
			began = true
			var term struct {
				Temperament string `json:"temperament"`
			}
			require.NoError(t, json.Unmarshal(e.Data, &term))
			require.Equal(t, official.ID, term.Temperament)
		}
	}
	require.True(t, began, "the official's taking office is in the journal")
	var weatherDay sql.NullInt64
	var officialID string
	require.NoError(t, db.QueryRow(`SELECT weather_day, official FROM towns WHERE user_id = 1`).Scan(&weatherDay, &officialID))
	require.True(t, weatherDay.Valid)
	require.Equal(t, today, weatherDay.Int64, "today's weather has been had")
	require.Equal(t, official.ID, officialID)

	two, err := svc.MyTown(ctx, 2)
	require.NoError(t, err)
	require.True(t, two.Ready)
	require.False(t, two.CatchingUp)
	require.Equal(t, "famine", two.Condition, "a town unused for months loses homes")
	require.Greater(t, two.Provisions.FamineDays, 20.0)
	require.Less(t, two.Provisions.Vitality, 0.85)
	require.Zero(t, two.Provisions.DaysLeft)
	journal := map[string]bool{}
	for _, e := range two.Journal {
		journal[e.Kind] = true
	}
	require.True(t, journal["founded"] && journal["shrank"] && journal["famineBegan"], "founded, then its decline: %v", journal)
	var homesTwo int
	require.NoError(t, db.QueryRow(`SELECT (summary->>'homes')::int FROM towns WHERE user_id = 2`).Scan(&homesTwo))
	require.LessOrEqual(t, homesTwo, svc.ladder.KeptCap(svc.ladder.HomesFor(two.Points)*two.Provisions.Vitality+0.5), "no more homes than upkeep keeps")

	four, err := svc.MyTown(ctx, 4)
	require.NoError(t, err)
	require.Equal(t, "recovering", four.Condition, "back after a long absence: rebuilding")
	require.Greater(t, four.Provisions.Vitality, 0.3)
	require.Less(t, four.Provisions.Vitality, 0.98)

	// The sidebar's light check never makes a town.
	before, err := svc.State(ctx, 3)
	require.NoError(t, err)
	require.Equal(t, StateView{Enabled: true}, before)
	var made bool
	require.NoError(t, db.QueryRow(`SELECT EXISTS (SELECT 1 FROM towns WHERE user_id = 3)`).Scan(&made))
	require.False(t, made)

	// Customer 3 opens their town for the first time: it is made and founded on the next tick.
	three, err := svc.MyTown(ctx, 3)
	require.NoError(t, err)
	require.False(t, three.Ready)
	require.Equal(t, "founding", three.Condition)
	require.NoError(t, svc.Tick(ctx))
	three, err = svc.MyTown(ctx, 3)
	require.NoError(t, err)
	require.True(t, three.Ready)
	require.Equal(t, "thriving", three.Condition)
	after, err := svc.State(ctx, 3)
	require.NoError(t, err)
	require.Equal(t, StateView{Enabled: true, Ready: true, Name: three.Name, Tier: 0, Condition: "thriving"}, after)

	// The region: every town placed, customer 2 helped by a thriving neighbour.
	require.NoError(t, svc.RegionTick(ctx))
	// 事件 (ag-town-21): the campaign rides in the summary, and the region hands each town its linked towns' pull.
	var ideologyRaw, inputsRaw []byte
	require.NoError(t, db.QueryRow(`SELECT summary->'ideology', ideology_inputs FROM towns WHERE user_id = 1`).Scan(&ideologyRaw, &inputsRaw))
	var campaign struct {
		Campaign *struct {
			Intensity float64 `json:"intensity"`
		} `json:"campaign"`
		Fervour   *float64 `json:"fervour"`
		Alignment *float64 `json:"alignment"`
	}
	require.NoError(t, json.Unmarshal(ideologyRaw, &campaign))
	require.NotNil(t, campaign.Campaign, "the wave over the town")
	require.NotNil(t, campaign.Fervour)
	require.NotNil(t, campaign.Alignment)
	var handed IdeologyInputs
	require.NoError(t, json.Unmarshal(inputsRaw, &handed))
	require.Equal(t, dayNumber(time.Now()), handed.Day)
	require.NotNil(t, handed.Influence, "its neighbours' pull")
	region, err := svc.Region(ctx, 1)
	require.NoError(t, err)
	require.Len(t, region.Towns, 4)
	mine := 0
	names := map[string]bool{}
	for _, entry := range region.Towns {
		require.False(t, names[entry.Name], "no two towns share a name")
		names[entry.Name] = true
		require.Contains(t, []int{1, 2, 3}, entry.Size)
		require.NotContains(t, []string{"", "founding"}, entry.Condition)
		if entry.Mine {
			mine++
			require.Equal(t, one.ID, entry.ID)
			require.NotNil(t, entry.Homes, "the reader's own town keeps its exact homes")
		} else {
			require.Nil(t, entry.Homes, "other towns show a size bucket only")
		}
	}
	require.Equal(t, 1, mine)
	var aid float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(aid_points), 0)::float8 FROM town_aid_daily WHERE user_id = 2`).Scan(&aid))
	// Grain from a neighbour whose official gives; an official who does not leaves the relation the
	// worse for it. Either way, something happened between customer 2 and a neighbour that could help.
	var snubbed int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_relations WHERE (a_user = 2 OR b_user = 2) AND score < 0`).Scan(&snubbed))
	require.True(t, aid > 0 || snubbed > 0, "grain sent, or a neighbour in need left without help")
	var keptTwo float64
	require.NoError(t, db.QueryRow(`SELECT kept_homes FROM towns WHERE user_id = 2`).Scan(&keptTwo))
	require.LessOrEqual(t, aid, aidLimitOfUpkeep*svc.ladder.UpkeepFor(keptTwo)+1e-4, "no more than half a day's upkeep in a day")
	helped, err := svc.MyTown(ctx, 2)
	require.NoError(t, err)
	require.InDelta(t, aid, helped.Provisions.Aid, 1e-4)
	var paid float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(points), 0)::float8 FROM town_spend_daily WHERE kind = 'aid'`).Scan(&paid))
	require.InDelta(t, aid, paid, 1e-4, "the senders' public funds paid for the grain, point for point")
	require.NotEmpty(t, region.News)
	raw, _ = json.Marshal(region)
	require.NotContains(t, string(raw), `"user_id"`)
	require.NotContains(t, string(raw), `"homes":`+"0,", "no exact homes for other towns")
	// Customer 2 reads the news: grain sent to them is marked theirs and keeps its time; news
	// between the other two towns would be dated to the day.
	theirs, err := svc.Region(ctx, 2)
	require.NoError(t, err)
	marked := false
	for _, n := range theirs.News {
		require.Greater(t, n.Amount, 0.0)
		if n.ToMine {
			marked = n.Kind == "aidSent" || marked
			require.False(t, n.FromMine)
		} else if !n.FromMine {
			h, m, sec := n.At.In(shanghai).Clock()
			require.Equal(t, [3]int{0, 0, 0}, [3]int{h, m, sec}, "others' dealings carry the day only")
		}
	}
	require.True(t, marked || aid == 0, "the aid to customer 2 is marked as theirs")
	require.Len(t, region.Relations, len(region.Links), "every link says how its towns get on")
	nearby, err := svc.MyTown(ctx, 1)
	require.NoError(t, err)
	require.Len(t, nearby.Neighbours, 3, "the three nearest towns")
	for _, n := range nearby.Neighbours {
		require.NotEqual(t, one.ID, n.ID)
		require.Contains(t, []string{"strained", "distant", "acquainted", "friendly", "twinned"}, n.Relation.Level)
	}

	// Neighbours trade: customer 1 has wool to spare and wants for tools; customer 4 the other way
	// round. They swap, whoever is in office, and a relation that was close to warming tips over.
	setTestWarehouseStock(t, svc.store, 1, map[string]int{"wool": 80, "tools": 2, "planks": 40})
	setTestWarehouseStock(t, svc.store, 4, map[string]int{"wool": 3, "tools": 75, "planks": 5})
	_, err = db.Exec(`INSERT INTO town_relations (a_user, b_user, score, deals, updated_at) VALUES (1, 4, 18.5, 3, NOW())
		ON CONFLICT (a_user, b_user) DO UPDATE SET score = 18.5, deals = 3, updated_at = NOW()`)
	require.NoError(t, err)
	_, err = db.Exec(`DELETE FROM town_region_links WHERE kind IN ('barter', 'relief', 'trade')`)
	require.NoError(t, err)
	var deliveryCursor int64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(MAX(id),0) FROM town_transfer_deliveries`).Scan(&deliveryCursor))
	require.NoError(t, svc.RegionTick(ctx))
	nameOf := map[int64]string{}
	for _, id := range []int64{1, 4} {
		var name string
		require.NoError(t, db.QueryRow(`SELECT name FROM towns WHERE user_id = $1`, id).Scan(&name))
		nameOf[id] = name
	}
	// eventWith is a town's latest journal line of a kind about the other town, or nil.
	eventWith := func(userID int64, kind, other string) json.RawMessage {
		var data []byte
		err := db.QueryRow(`SELECT data FROM town_events WHERE user_id = $1 AND kind = $2 AND (data->>'with' = $3 OR data->>'to' = $3 OR data->>'from' = $3)
			ORDER BY id DESC LIMIT 1`, userID, kind, other).Scan(&data)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		require.NoError(t, err)
		return data
	}
	var swap struct {
		Transfer string `json:"offer"`
		Gave     struct {
			Good   string `json:"good"`
			Amount int    `json:"amount"`
		} `json:"gave"`
		Got struct {
			Good   string `json:"good"`
			Amount int    `json:"amount"`
		} `json:"got"`
	}
	bartered := eventWith(1, "barter", nameOf[4])
	require.NotNil(t, bartered, "customer 1 traded with customer 4")
	require.NotNil(t, eventWith(4, "barter", nameOf[1]), "and customer 4 with customer 1")
	require.NoError(t, json.Unmarshal(bartered, &swap))
	require.Equal(t, "wool", swap.Gave.Good)
	require.Equal(t, "tools", swap.Got.Good)
	require.Equal(t, tradeAmount, swap.Gave.Amount)
	require.InDelta(t, tradeAmount, swap.Got.Amount, 4, "the shrewder official gets a little more")
	require.NotEmpty(t, swap.Transfer)
	// This is a region-wide tick, not an isolated pair: another neighbour can receive a
	// legitimate gift or trade too. Reconcile every new outgoing leg against the saved stock,
	// while checking this particular barter's durable incoming receipt separately.
	var outgoingWool int
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(d.amount),0) FROM town_transfer_deliveries d
		JOIN town_transfers x ON x.id=d.transfer_id WHERE d.id>$1 AND d.good='wool' AND
		((x.from_user=1 AND d.user_id=x.to_user) OR (x.to_user=1 AND d.user_id=x.from_user))`, deliveryCursor).Scan(&outgoingWool))
	var recordedWool int
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(CASE WHEN x.from_user=1 AND x.give_good='wool' THEN x.give_amount
		WHEN x.to_user=1 AND x.want_good='wool' THEN x.want_amount ELSE 0 END),0)
		FROM town_transfers x WHERE x.id IN (SELECT transfer_id FROM town_transfer_deliveries WHERE id>$1)`, deliveryCursor).Scan(&recordedWool))
	t.Logf("this region tick: barter wool=%d, recorded outgoing=%d, durable outgoing=%d, saved wool=%d", swap.Gave.Amount, recordedWool, outgoingWool, savedStock(t, svc.store, 1, "wool"))
	require.GreaterOrEqual(t, outgoingWool, swap.Gave.Amount)
	require.Equal(t, recordedWool, outgoingWool, "all new transfer debits have matching durable delivery legs")
	require.Equal(t, 80-outgoingWool, savedStock(t, svc.store, 1, "wool"), "all outgoing goods have already left the real saved warehouses")
	var incoming int
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(amount-delivered),0) FROM town_transfer_deliveries
		WHERE transfer_id=$1 AND id>$2 AND user_id=4 AND good='wool'`, swap.Transfer, deliveryCursor).Scan(&incoming))
	require.Equal(t, swap.Gave.Amount, incoming, "incoming goods are durable until the saved-world receipt commits")
	warmed := eventWith(1, "relationChanged", nameOf[4])
	require.NotNil(t, warmed, "the swap tipped the relation over")
	require.Contains(t, string(warmed), `"level": "acquainted"`)

	// Customer 4 was struck by a disaster an hour ago: a neighbour sends building materials, or its
	// official leaves it without, and the relation shows it.
	var before14 float64
	require.NoError(t, db.QueryRow(`SELECT score FROM town_relations WHERE a_user = 1 AND b_user = 4`).Scan(&before14))
	_, err = db.Exec(`UPDATE towns SET disaster_at = NOW() - interval '1 hour' WHERE user_id = 4`)
	require.NoError(t, err)
	require.NoError(t, svc.RegionTick(ctx))
	var after14 float64
	require.NoError(t, db.QueryRow(`SELECT score FROM town_relations WHERE a_user = 1 AND b_user = 4`).Scan(&after14))
	if eventWith(4, "reliefReceived", nameOf[1]) != nil {
		require.NotNil(t, eventWith(1, "reliefSent", nameOf[4]))
		require.Greater(t, after14, before14, "help warms the relation")
	} else {
		require.Less(t, after14, before14, "no help cools it")
	}
	community, err := svc.Region(ctx, 1)
	require.NoError(t, err)
	swapped := false
	for _, n := range community.News {
		if n.Kind == "barter" {
			swapped = true
			require.NotEmpty(t, n.Got)
			require.Greater(t, n.GotAmount, 0.0)
		}
	}
	require.True(t, swapped, "the swap is region news")
	for _, n := range region.News {
		require.False(t, n.ToMine, "customer 1 received no aid")
		if !n.FromMine {
			h, m, sec := n.At.In(shanghai).Clock()
			require.Equal(t, [3]int{0, 0, 0}, [3]int{h, m, sec})
		}
	}

	// Optionally, the responses as fixtures for the page's tests (TOWN_FIXTURE_DIR; synthetic customers only).
	if dir := os.Getenv("TOWN_FIXTURE_DIR"); dir != "" {
		require.NoError(t, os.MkdirAll(dir, 0o755))
		write := func(name string, v any) {
			b, err := json.MarshalIndent(v, "", "  ")
			require.NoError(t, err)
			require.NoError(t, os.WriteFile(filepath.Join(dir, name), append(b, byte(10)), 0o644))
		}
		fed, err := svc.MyTown(ctx, 1)
		require.NoError(t, err)
		hungry, err := svc.MyTown(ctx, 2)
		require.NoError(t, err)
		back, err := svc.MyTown(ctx, 4)
		require.NoError(t, err)
		never, err := svc.MyTown(ctx, 3)
		require.NoError(t, err)
		write("town-thriving.json", fed)
		write("town-famine.json", hungry)
		write("town-recovering.json", back)
		write("town-never-used.json", never)
		write("town-founding.json", TownView{Enabled: true, Ready: false, CatchingUp: true, ID: three.ID, Condition: "founding", Credit: Credit, Journal: []Event{}})
		write("town-disabled.json", TownView{Enabled: false, Credit: Credit, Journal: []Event{}})
		write("region-as-thriving.json", region)
		write("region-as-famine.json", theirs)
		ready, err := svc.State(ctx, 1)
		require.NoError(t, err)
		write("state-ready.json", ready)
		write("state-not-founded.json", StateView{Enabled: true})
		write("state-disabled.json", StateView{})
		// The neighbours' dealings, as the two customers' journals have them.
		for _, id := range []int64{1, 4} {
			view, err := svc.MyTown(ctx, id)
			require.NoError(t, err)
			kept := []Event{}
			for _, e := range view.Journal {
				switch e.Kind {
				case "barter", "reliefSent", "reliefReceived", "relationChanged", "termBegan", "aidSent", "aidReceived", "tradeSent", "tradeReceived":
					kept = append(kept, e)
				}
			}
			write(fmt.Sprintf("journal-community-%d.json", id), kept)
		}
		region, err = svc.Region(ctx, 1)
		require.NoError(t, err)
		write("region-as-thriving.json", region)
	}

	// The HTTP surface: the customer's own town only.
	gin.SetMode(gin.TestMode)
	r := gin.New()
	var who int64 = 1
	h := NewHandler(svc, func(*gin.Context) (int64, bool) { return who, true }, func(*gin.Context) bool { return who == 5 })
	h.Register(r.Group("/api/v1/town"))
	h.RegisterAdmin(r.Group("/api/v1/admin/town"))
	get := func(path string, header http.Header) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		for k, v := range header {
			req.Header[k] = v
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}
	rec := get("/api/v1/town/save", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "gzip", rec.Header().Get("Content-Encoding"))
	zr, err := gzip.NewReader(bytes.NewReader(rec.Body.Bytes()))
	require.NoError(t, err)
	save, err := io.ReadAll(zr)
	require.NoError(t, err)
	var file struct {
		Format string `json:"format"`
	}
	require.NoError(t, json.Unmarshal(save, &file))
	require.Equal(t, "inkline-town/save", file.Format)
	rec = get("/api/v1/town/save", http.Header{"If-None-Match": {rec.Header().Get("ETag")}})
	require.Equal(t, http.StatusNotModified, rec.Code)
	// Two customers whose towns stand at the same version: one's validator never answers for the
	// other's save (a conditional GET from customer 2 with customer 1's ETag gets the full save).
	_, err = db.Exec(`UPDATE towns SET version = 7 WHERE user_id IN (1, 2)`)
	require.NoError(t, err)
	first := get("/api/v1/town/save", nil)
	require.Equal(t, http.StatusOK, first.Code)
	who = 2
	second := get("/api/v1/town/save", http.Header{"If-None-Match": {first.Header().Get("ETag")}})
	require.Equal(t, http.StatusOK, second.Code, "another customer's ETag is not a match")
	require.NotEqual(t, first.Header().Get("ETag"), second.Header().Get("ETag"))
	require.Equal(t, http.StatusNotModified, get("/api/v1/town/save", http.Header{"If-None-Match": {second.Header().Get("ETag")}}).Code, "the customer's own copy still revalidates")
	who = 1

	put := func(body []byte) int {
		req := httptest.NewRequest(http.MethodPut, "/api/v1/town/picture", bytes.NewReader(body))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	require.Equal(t, http.StatusBadRequest, put([]byte("<svg/>")))
	require.Equal(t, http.StatusRequestEntityTooLarge, put(append([]byte{0xff, 0xd8, 0xff}, make([]byte, maxPicture)...)))
	require.Equal(t, http.StatusOK, put([]byte{0xff, 0xd8, 0xff, 0xe0, 1, 2, 3}))
	require.Equal(t, http.StatusOK, get("/api/v1/town/picture", nil).Code)
	who = 2
	require.Equal(t, http.StatusNotFound, get("/api/v1/town/picture", nil).Code, "another customer's picture is never served")
	require.Equal(t, http.StatusForbidden, get("/api/v1/admin/town", nil).Code)
	require.Equal(t, http.StatusForbidden, get("/api/v1/admin/town/1/save", nil).Code)
	who = 5
	adminList := get("/api/v1/admin/town", nil)
	require.Equal(t, http.StatusOK, adminList.Code, adminList.Body.String())
	// Since 8 December 2026 administrators play too: the oversight lists every active account, the
	// administrator's own among them.
	require.Contains(t, adminList.Body.String(), `"userId":5`)
	require.Contains(t, adminList.Body.String(), `"total":5`)
	var beforeVersion, afterVersion int64
	require.NoError(t, db.QueryRow(`SELECT version FROM towns WHERE user_id=1`).Scan(&beforeVersion))
	require.Equal(t, http.StatusOK, get("/api/v1/admin/town/1", nil).Code)
	inspection := get("/api/v1/admin/town/1/save", nil)
	require.Equal(t, http.StatusOK, inspection.Code)
	require.Equal(t, first.Body.Bytes(), inspection.Body.Bytes(), "administrator receives the selected customer's saved world")
	require.NoError(t, db.QueryRow(`SELECT version FROM towns WHERE user_id=1`).Scan(&afterVersion))
	require.Equal(t, beforeVersion, afterVersion, "inspection never modifies the town")
	require.Equal(t, http.StatusNotFound, get("/api/v1/admin/town/5/save", nil).Code)
	var adminTowns int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM towns WHERE user_id=5`).Scan(&adminTowns))
	require.Zero(t, adminTowns, "oversight alone founds no personal town")
	// The administrator's own town page founds and serves their town, as any customer's does.
	require.Equal(t, http.StatusOK, get("/api/v1/town", nil).Code)
	require.Equal(t, http.StatusOK, get("/api/v1/town/state", nil).Code)
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM towns WHERE user_id=5`).Scan(&adminTowns))
	require.Equal(t, 1, adminTowns, "the administrator's own visit founds their town")
}
