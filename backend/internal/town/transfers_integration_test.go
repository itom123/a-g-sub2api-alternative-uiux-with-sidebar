package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// A native local PostgreSQL with a four-connection pool exposes database locking bugs that an
// in-process mutex or sqlmock cannot. Every fixture uses its own disposable schema and genuine v8
// saved-world structure, with synthetic warehouse quantities and account identities.
func atomicFixture(t *testing.T) (*Service, *sql.DB, map[int64]string) {
	t.Helper()
	dsn := os.Getenv("TOWN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TOWN_TEST_DATABASE_URL to a disposable localhost PostgreSQL")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	b := make([]byte, 8)
	_, err = rand.Read(b)
	require.NoError(t, err)
	schema := "town_atomic_" + hex.EncodeToString(b)
	_, err = admin.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	db.SetMaxOpenConns(4)
	t.Cleanup(func() { _ = db.Close(); _, _ = admin.Exec("DROP SCHEMA " + schema + " CASCADE"); _ = admin.Close() })
	_, err = db.Exec(`CREATE TABLE users(id BIGINT PRIMARY KEY,role TEXT NOT NULL DEFAULT 'user',email TEXT NOT NULL DEFAULT '',
		balance NUMERIC NOT NULL DEFAULT 0,total_recharged NUMERIC NOT NULL DEFAULT 0,deleted_at TIMESTAMPTZ);
		CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);`)
	require.NoError(t, err)
	for _, name := range []string{"903_fork_usage_town.sql", "904_fork_town_transfers.sql", "905_fork_town_world.sql", "906_fork_town_commands.sql", "907_fork_town_ideology.sql"} {
		text, err := os.ReadFile(filepath.Join("..", "..", "migrations", name))
		require.NoError(t, err)
		_, err = db.Exec(string(text))
		require.NoError(t, err)
	}
	fixture, err := os.ReadFile(filepath.Join("..", "..", "..", "town", "test", "fixtures", "legacy-v8-town.json"))
	require.NoError(t, err)
	public := map[int64]string{}
	for id := int64(1); id <= 4; id++ {
		_, err = db.Exec(`INSERT INTO users(id,email) VALUES($1,$2)`, id, fmt.Sprintf("synthetic-%d@example.invalid", id))
		require.NoError(t, err)
		var file map[string]any
		require.NoError(t, json.Unmarshal(fixture, &file))
		world := fixtureValue[map[string]any](t, file["world"])
		resources := fixtureValue[map[string]any](t, world["resources"])
		fixtureValue[map[string]any](t, resources["Town/Charter"])["seed"] = float64(9000 + id)
		first := true
		for _, value := range fixtureValue[[]any](t, world["entities"]) {
			c := fixtureValue[map[string]any](t, fixtureValue[map[string]any](t, value)["components"])
			if c["Town/Storage"] == nil || c["Town/Inventory"] == nil {
				continue
			}
			inv := fixtureValue[map[string]any](t, c["Town/Inventory"])
			stock := map[string]any{}
			for g := range fixtureValue[map[string]any](t, inv["stock"]) {
				stock[g] = float64(0)
			}
			if first {
				stock["fish"] = float64(15)
				stock["planks"] = float64(40)
				stock["wool"] = float64(30)
				first = false
			}
			inv["stock"] = stock
		}
		require.False(t, first, "the genuine fixture has a real storage")
		text, err := json.Marshal(file)
		require.NoError(t, err)
		public[id] = fmt.Sprintf("00000000-0000-4000-8000-%012d", id)
		condition := "thriving"
		kept := 20
		if id == 4 {
			condition = "hungry"
			kept = 10
		}
		_, err = db.Exec(`INSERT INTO towns(user_id,public_id,seed,stem,name,tier,condition,points,growth_minutes,kept_homes,
			summary,save_gz,region_x,region_y,caught_up) VALUES($1,$2,$3,$4,$5,0,$6,40,180,$7,$8,$9,$10,$11,TRUE)`,
			id, public[id], 9000+id, fmt.Sprintf("s%d", id), fmt.Sprintf("试验%d屯", id), condition, kept,
			`{"homes":20,"stock":{"fish":15,"planks":40,"wool":30}}`, stockSave(t, string(text)), (id-1)%2, (id-1)/2)
		require.NoError(t, err)
		if id != 4 {
			_, err = db.Exec(`INSERT INTO town_usage_daily(user_id,bucket_date,requests,actual_cost_cny)
				SELECT $1,(NOW() AT TIME ZONE 'Asia/Shanghai')::date-n,50,400 FROM generate_series(1,60) n`, id)
			require.NoError(t, err)
		}
	}
	svc := NewService(db, Config{})
	svc.cfg.Enabled = true
	return svc, db, public
}

func savedStock(t *testing.T, s Store, id int64, good string) int {
	t.Helper()
	row, err := s.Town(t.Context(), id)
	require.NoError(t, err)
	require.NotNil(t, row)
	file := stockJSON(t, row.SaveGz)
	total := 0
	for _, e := range fixtureValue[[]any](t, fixtureValue[map[string]any](t, file["world"])["entities"]) {
		c := fixtureValue[map[string]any](t, fixtureValue[map[string]any](t, e)["components"])
		if c["Town/Storage"] != nil && c["Town/Inventory"] != nil {
			inv := fixtureValue[map[string]any](t, c["Town/Inventory"])
			n, _ := fixtureValue[map[string]any](t, inv["stock"])[good].(float64)
			total += int(n)
		}
	}
	return total
}

// Test setup changes actual warehouse stock and the matching census together. Forging only the
// summary used to make the old region test approve goods that the saved town never possessed.
func setTestWarehouseStock(t *testing.T, s Store, id int64, desired map[string]int) {
	t.Helper()
	row, err := s.Town(t.Context(), id)
	require.NoError(t, err)
	file := stockJSON(t, row.SaveGz)
	first := true
	for _, e := range fixtureValue[[]any](t, fixtureValue[map[string]any](t, file["world"])["entities"]) {
		c := fixtureValue[map[string]any](t, fixtureValue[map[string]any](t, e)["components"])
		if c["Town/Storage"] == nil || c["Town/Inventory"] == nil {
			continue
		}
		inv := fixtureValue[map[string]any](t, c["Town/Inventory"])
		stock := fixtureValue[map[string]any](t, inv["stock"])
		for good := range stock {
			stock[good] = float64(0)
		}
		if first {
			for good, amount := range desired {
				stock[good] = float64(amount)
			}
			first = false
		}
	}
	require.False(t, first)
	text, err := json.Marshal(file)
	require.NoError(t, err)
	stock, err := json.Marshal(desired)
	require.NoError(t, err)
	_, err = s.DB.Exec(`UPDATE towns SET save_gz=$2,summary=jsonb_set(summary,'{stock}',$3::jsonb),version=version+1 WHERE user_id=$1`, id, stockSave(t, string(text)), stock)
	require.NoError(t, err)
}

func TestAtomicGiftRetriesAcrossInstancesAndPoolSaturation(t *testing.T) {
	s, db, public := atomicFixture(t)
	other := NewService(db, Config{})
	other.cfg.Enabled = true
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	results := make(chan error, 20)
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			service := s
			if i%2 == 1 {
				service = other
			}
			results <- service.SendGift(ctx, 1, public[2], GoodAmount{"fish", 10}, "lost-response-retry-0001")
		}(i)
	}
	wg.Wait()
	close(results)
	for err := range results {
		require.NoError(t, err)
	}
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
	var transfers, deliveries, receipts int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_transfers`).Scan(&transfers))
	require.Equal(t, 1, transfers)
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(amount-delivered),0) FROM town_transfer_deliveries`).Scan(&deliveries))
	require.Equal(t, 10, deliveries)
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_transfer_requests`).Scan(&receipts))
	require.Equal(t, 1, receipts)
	require.ErrorContains(t, s.SendGift(ctx, 1, public[2], GoodAmount{"fish", 1}, "lost-response-retry-0001"), "requestMismatch")
	// A fresh gateway after a lost HTTP response returns the durable result, without a second debit.
	restarted := NewService(db, Config{})
	restarted.cfg.Enabled = true
	require.NoError(t, restarted.SendGift(ctx, 1, public[2], GoodAmount{"fish", 10}, "lost-response-retry-0001"))
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
}

func TestAtomicGiftCannotOversellDifferentNeighbours(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	results := make(chan error, 2)
	for _, to := range []int64{2, 3} {
		go func(to int64) {
			results <- s.SendGift(ctx, 1, public[to], GoodAmount{"fish", 10}, fmt.Sprintf("concurrent-neighbour-%d", to))
		}(to)
	}
	succeeded := 0
	for i := 0; i < 2; i++ {
		err := <-results
		if err == nil {
			succeeded++
		} else {
			var refused *DealingError
			require.ErrorAs(t, err, &refused)
			require.Equal(t, "noGoods", refused.Reason)
		}
	}
	require.Equal(t, 1, succeeded)
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
	var incoming int
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(amount-delivered),0) FROM town_transfer_deliveries WHERE good='fish'`).Scan(&incoming))
	require.Equal(t, 10, incoming)
}

func TestAtomicGiftFailureRollsBackStockQuotaEventsAndReceipt(t *testing.T) {
	s, db, public := atomicFixture(t)
	_, err := db.Exec(`CREATE FUNCTION fail_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic dispatch failure'; END $$;
		CREATE TRIGGER fail_dispatch BEFORE INSERT ON town_transfer_deliveries FOR EACH ROW EXECUTE FUNCTION fail_dispatch();`)
	require.NoError(t, err)
	err = s.SendGift(t.Context(), 1, public[2], GoodAmount{"fish", 10}, "crash-before-dispatch-001")
	require.ErrorContains(t, err, "synthetic dispatch failure")
	require.Equal(t, 15, savedStock(t, s.store, 1, "fish"))
	for _, table := range []string{"town_transfers", "town_transfer_deliveries", "town_transfer_requests", "town_region_links", "town_events", "town_relations"} {
		var count int
		require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM "+table).Scan(&count))
		require.Zero(t, count, table)
	}
	_, err = db.Exec(`DROP TRIGGER fail_dispatch ON town_transfer_deliveries;DROP FUNCTION fail_dispatch();`)
	require.NoError(t, err)
	require.NoError(t, s.SendGift(t.Context(), 1, public[2], GoodAmount{"fish", 10}, "crash-before-dispatch-001"))
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
}

func TestAtomicAidCapAndFundLedgerUnderConcurrency(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	results := make(chan error, 3)
	for _, from := range []int64{1, 2, 3} {
		go func(from int64) {
			results <- s.SendAid(ctx, from, public[4], .5, fmt.Sprintf("concurrent-grain-%04d", from))
		}(from)
	}
	for i := 0; i < 3; i++ {
		if err := <-results; err != nil {
			var refused *DealingError
			require.True(t, errors.As(err, &refused), err)
		}
	}
	var aid, spent float64
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(aid_points),0)::float8 FROM town_aid_daily WHERE user_id=4`).Scan(&aid))
	require.NoError(t, db.QueryRow(`SELECT COALESCE(SUM(points),0)::float8 FROM town_spend_daily WHERE kind='aid'`).Scan(&spent))
	require.Greater(t, aid, 0.0)
	require.LessOrEqual(t, aid, aidLimitOfUpkeep*s.ladder.UpkeepFor(10)+1e-9)
	require.InDelta(t, aid, spent, 1e-9, "grain never appears without the matching fund debit")
	var points, balance float64
	require.NoError(t, db.QueryRow(`SELECT SUM(points) FROM towns`).Scan(&points))
	require.Equal(t, float64(160), points)
	require.NoError(t, db.QueryRow(`SELECT SUM(balance) FROM users`).Scan(&balance))
	require.Zero(t, balance)
}

// A controlled engine answer isolates the SQL commit boundary. Actual Node delivery arithmetic and
// saved-world compatibility are tested separately; this helper makes no claim to simulate a town.
func creditAnswer(t *testing.T, row *TownRow, good string, n int, receipts []DeliveryReceipt) (AdvanceOutput, []byte) {
	t.Helper()
	file := stockJSON(t, row.SaveGz)
	for _, e := range fixtureValue[[]any](t, fixtureValue[map[string]any](t, file["world"])["entities"]) {
		c := fixtureValue[map[string]any](t, fixtureValue[map[string]any](t, e)["components"])
		if c["Town/Storage"] == nil || c["Town/Inventory"] == nil {
			continue
		}
		stock := fixtureValue[map[string]any](t, fixtureValue[map[string]any](t, c["Town/Inventory"])["stock"])
		current, _ := stock[good].(float64)
		stock[good] = current + float64(n)
		break
	}
	text, err := json.Marshal(file)
	require.NoError(t, err)
	var summary map[string]any
	require.NoError(t, json.Unmarshal(row.Summary, &summary))
	stock := fixtureValue[map[string]any](t, summary["stock"])
	current, _ := stock[good].(float64)
	stock[good] = current + float64(n)
	data, err := json.Marshal(summary)
	require.NoError(t, err)
	return AdvanceOutput{Name: row.Name, Tier: row.Tier, EngineVersion: "ag-town-10", GrowthMinutes: row.GrowthMinutes, Done: true,
		Summary: data, Deliveries: receipts}, stockSave(t, string(text))
}

func commitCredit(ctx context.Context, s Store, row *TownRow, out AdvanceOutput, save []byte, deliveries []Delivery) error {
	return s.Advanced(ctx, row.UserID, out, save, row.Points, nil, Applied{Condition: row.Condition, KeptHomes: row.KeptHomes, Hungry: row.Hungry}, nil, row.Version, deliveries)
}

func TestAtomicDeliveryReceiptAndStaleEngineCommit(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	stale, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.NoError(t, s.SendGift(ctx, 1, public[2], GoodAmount{"fish", 10}, "receipt-delivery-gift-001"))
	require.ErrorIs(t, s.store.Looked(ctx, 1, "famine", 0, nil, stale.Version), ErrTownChanged, "an old upkeep-only check cannot overwrite a command's newer state")
	oldOut, oldSave := creditAnswer(t, stale, "fish", 0, nil)
	require.ErrorIs(t, commitCredit(ctx, s.store, stale, oldOut, oldSave, nil), ErrTownChanged)
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"), "an in-flight pre-reservation save cannot restore the exported stock")
	row, err := s.store.Town(ctx, 2)
	require.NoError(t, err)
	sent, err := s.store.PendingDeliveries(ctx, 2, time.Now())
	require.NoError(t, err)
	require.Len(t, sent, 1)
	out, save := creditAnswer(t, row, "fish", 5, []DeliveryReceipt{{ID: sent[0].ID, Amount: 5}})
	require.NoError(t, commitCredit(ctx, s.store, row, out, save, sent))
	require.Equal(t, 20, savedStock(t, s.store, 2, "fish"))
	require.ErrorIs(t, commitCredit(ctx, s.store, row, out, save, sent), ErrTownChanged, "a repeated engine answer cannot credit twice")
	remaining, err := s.store.PendingDeliveries(ctx, 2, time.Now().Add(6*time.Minute))
	require.NoError(t, err)
	require.Len(t, remaining, 1)
	require.Equal(t, 5, remaining[0].Amount)
	var state string
	require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers`).Scan(&state))
	require.Equal(t, "dispatched", state)
	row, err = s.store.Town(ctx, 2)
	require.NoError(t, err)
	bad, badSave := creditAnswer(t, row, "fish", 5, []DeliveryReceipt{{ID: "999999999", Amount: 5}})
	require.Error(t, commitCredit(ctx, s.store, row, bad, badSave, remaining))
	require.Equal(t, 20, savedStock(t, s.store, 2, "fish"), "a bad receipt rolls back the new saved world too")
	out, save = creditAnswer(t, row, "fish", 5, []DeliveryReceipt{{ID: remaining[0].ID, Amount: 5}})
	require.NoError(t, commitCredit(ctx, s.store, row, out, save, remaining))
	require.Equal(t, 25, savedStock(t, s.store, 2, "fish"))
	require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers`).Scan(&state))
	require.Equal(t, "confirmed", state)
	remaining, err = s.store.PendingDeliveries(ctx, 2, time.Now().Add(24*time.Hour))
	require.NoError(t, err)
	require.Empty(t, remaining)
}

func TestAtomicOfferEscrowExpiryReturnsOnce(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	offer, err := s.OfferBarter(ctx, 1, public[2], GoodAmount{"fish", 10}, GoodAmount{"wool", 5}, "escrow-expiry-offer-001")
	require.NoError(t, err)
	require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
	err = s.SendGift(ctx, 1, public[3], GoodAmount{"fish", 10}, "cannot-export-escrow-001")
	require.ErrorContains(t, err, "noGoods")
	_, err = db.Exec(`UPDATE town_transfers SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1`, offer.ID)
	require.NoError(t, err)
	require.NoError(t, s.store.expireTransfers(ctx, time.Now()))
	require.NoError(t, s.store.expireTransfers(ctx, time.Now()))
	var amount, count int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*),COALESCE(SUM(amount-delivered),0) FROM town_transfer_deliveries WHERE transfer_id=$1`, offer.ID).Scan(&count, &amount))
	require.Equal(t, 1, count)
	require.Equal(t, 10, amount)
	var state string
	require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers WHERE id=$1`, offer.ID).Scan(&state))
	require.Equal(t, "expired", state)
	require.ErrorContains(t, s.AnswerOffer(ctx, 2, offer.ID, "accept", "cannot-accept-expired-001"), "settled")
}

func TestAtomicOfferAnswerRaceAndDeletedPeerRefund(t *testing.T) {
	for _, deletedPeer := range []bool{false, true} {
		t.Run(fmt.Sprintf("deleted=%v", deletedPeer), func(t *testing.T) {
			s, db, public := atomicFixture(t)
			ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
			defer cancel()
			offer, err := s.OfferBarter(ctx, 1, public[2], GoodAmount{"fish", 10}, GoodAmount{"wool", 5}, "offer-answer-race-001")
			require.NoError(t, err)
			if deletedPeer {
				_, err = db.Exec(`DELETE FROM users WHERE id=2`)
				require.NoError(t, err)
				require.NoError(t, s.AnswerOffer(ctx, 1, offer.ID, "withdraw", "withdraw-deleted-peer-001"))
			} else {
				results := make(chan error, 2)
				go func() { results <- s.AnswerOffer(ctx, 2, offer.ID, "accept", "answer-race-accept-001") }()
				go func() { results <- s.AnswerOffer(ctx, 1, offer.ID, "withdraw", "answer-race-withdraw-001") }()
				success := 0
				for i := 0; i < 2; i++ {
					err := <-results
					if err == nil {
						success++
					} else {
						require.ErrorContains(t, err, "settled")
					}
				}
				require.Equal(t, 1, success)
			}
			var state string
			require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers WHERE id=$1`, offer.ID).Scan(&state))
			var fish int
			require.NoError(t, db.QueryRow(`SELECT SUM(amount-delivered) FROM town_transfer_deliveries WHERE transfer_id=$1 AND good='fish'`, offer.ID).Scan(&fish))
			require.Equal(t, 10, fish, "one held quantity becomes exactly one delivery or refund")
			if state == "withdrawn" {
				if !deletedPeer {
					require.Equal(t, 30, savedStock(t, s.store, 2, "wool"))
				}
			} else {
				require.Equal(t, "dispatched", state)
				require.Equal(t, 25, savedStock(t, s.store, 2, "wool"))
			}
		})
	}
}

func TestAtomicRealNodeReceiptCommitsWithSavedWorld(t *testing.T) {
	s, db, public := atomicFixture(t)
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	var extensions map[string]any
	require.NoError(t, json.Unmarshal([]byte(`{"agConstruction":{"version":1,"pendingMinutes":0.0625,"lastFundMinute":37},"agOperations":{"version":1,"through":1800000000000,"minutes":14,"skippedRealMs":0}}`), &extensions))
	for _, id := range []int64{1, 2} {
		initial, err := s.store.Town(ctx, id)
		require.NoError(t, err)
		file := stockJSON(t, initial.SaveGz)
		for key, value := range extensions {
			file[key] = value
		}
		blob, err := json.Marshal(file)
		require.NoError(t, err)
		_, err = db.Exec(`UPDATE towns SET save_gz=$2 WHERE user_id=$1`, id, stockSave(t, string(blob)))
		require.NoError(t, err)
	}
	require.NoError(t, s.SendGift(ctx, 1, public[2], GoodAmount{"fish", 10}, "real-node-delivery-001"))
	sender, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	for key, value := range extensions {
		require.Equal(t, value, stockJSON(t, sender.SaveGz)[key], "debiting real stock preserves future save state")
	}
	row, err := s.store.Town(ctx, 2)
	require.NoError(t, err)
	sent, err := s.store.PendingDeliveries(ctx, 2, time.Now())
	require.NoError(t, err)
	require.Len(t, sent, 1)
	engine, err := NewEngine("", t.TempDir(), 20*time.Second)
	require.NoError(t, err)
	save := base64.StdEncoding.EncodeToString(row.SaveGz)
	out, err := engine.Advance(ctx, AdvanceInput{Seed: row.Seed, SaveGzB64: &save, Points: 40, GrowthMinutes: row.GrowthMinutes, KeptHomes: 20, Vitality: 1, BudgetMinutes: .001, Deliveries: sent})
	require.NoError(t, err)
	require.Equal(t, s.ladder.EngineVersion, out.EngineVersion, "the real receipt comes from the currently bundled engine")
	require.Equal(t, []DeliveryReceipt{{ID: sent[0].ID, Amount: 10}}, out.Deliveries)
	compressed, err := base64.StdEncoding.DecodeString(out.SaveGzB64)
	require.NoError(t, err)
	before := stockJSON(t, row.SaveGz)
	require.NoError(t, commitCredit(ctx, s.store, row, out, compressed, sent))
	require.Equal(t, 25, savedStock(t, s.store, 2, "fish"))
	next, err := s.store.Town(ctx, 2)
	require.NoError(t, err)
	after := stockJSON(t, next.SaveGz)
	for key, value := range extensions {
		require.Equal(t, value, after[key], "the real engine receipt and saved-world commit preserve future save state")
	}
	charter := func(file map[string]any) any {
		world := fixtureValue[map[string]any](t, file["world"])
		return fixtureValue[map[string]any](t, world["resources"])["Town/Charter"]
	}
	require.Equal(t, charter(before), charter(after))
	var state string
	require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers`).Scan(&state))
	require.Equal(t, "confirmed", state)
	require.ErrorIs(t, commitCredit(ctx, s.store, row, out, compressed, sent), ErrTownChanged)
}

func TestAtomicBarterSecondLegFailureAndAidSpendFailure(t *testing.T) {
	t.Run("barter second leg", func(t *testing.T) {
		s, db, public := atomicFixture(t)
		offer, err := s.OfferBarter(t.Context(), 1, public[2], GoodAmount{"fish", 10}, GoodAmount{"wool", 5}, "failure-offer-create-001")
		require.NoError(t, err)
		_, err = db.Exec(`CREATE FUNCTION reject_second_leg() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id=1 THEN RAISE EXCEPTION 'synthetic second leg failure'; END IF;RETURN NEW;END $$;
			CREATE TRIGGER reject_second_leg BEFORE INSERT ON town_transfer_deliveries FOR EACH ROW EXECUTE FUNCTION reject_second_leg()`)
		require.NoError(t, err)
		err = s.AnswerOffer(t.Context(), 2, offer.ID, "accept", "failure-offer-accept-001")
		require.ErrorContains(t, err, "synthetic second leg failure")
		require.Equal(t, 5, savedStock(t, s.store, 1, "fish"))
		require.Equal(t, 30, savedStock(t, s.store, 2, "wool"))
		var n int
		require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_transfer_deliveries`).Scan(&n))
		require.Zero(t, n)
		var state string
		require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers WHERE id=$1`, offer.ID).Scan(&state))
		require.Equal(t, "reserved", state)
		_, err = db.Exec(`DROP TRIGGER reject_second_leg ON town_transfer_deliveries;DROP FUNCTION reject_second_leg()`)
		require.NoError(t, err)
		require.NoError(t, s.AnswerOffer(t.Context(), 2, offer.ID, "accept", "failure-offer-accept-001"))
		require.Equal(t, 25, savedStock(t, s.store, 2, "wool"))
		require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_transfer_deliveries`).Scan(&n))
		require.Equal(t, 2, n)
	})
	t.Run("aid fund failure", func(t *testing.T) {
		s, db, public := atomicFixture(t)
		_, err := db.Exec(`CREATE FUNCTION reject_aid_spend() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic aid spend failure';END $$;
			CREATE TRIGGER reject_aid_spend BEFORE INSERT ON town_spend_daily FOR EACH ROW EXECUTE FUNCTION reject_aid_spend()`)
		require.NoError(t, err)
		err = s.SendAid(t.Context(), 1, public[4], .5, "failure-aid-spend-001")
		require.ErrorContains(t, err, "synthetic aid spend failure")
		for _, table := range []string{"town_aid_daily", "town_transfers", "town_transfer_requests", "town_spend_daily", "town_region_links", "town_events"} {
			var n int
			require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM `+table).Scan(&n))
			require.Zero(t, n, table)
		}
		_, err = db.Exec(`DROP TRIGGER reject_aid_spend ON town_spend_daily;DROP FUNCTION reject_aid_spend()`)
		require.NoError(t, err)
		require.NoError(t, s.SendAid(t.Context(), 1, public[4], .5, "failure-aid-spend-001"))
	})
}
