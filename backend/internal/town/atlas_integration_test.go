package town

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func atlasFixture(t *testing.T) (*Service, *sql.DB, map[int64]string, *AtlasProfile) {
	t.Helper()
	s, db, ids := atomicFixture(t)
	s.cfg.WorldEnabled = true
	s.cfg.Secret = []byte("synthetic-world-integration-key")
	_, err := db.Exec(`UPDATE towns SET region_x=40,region_y=40,summary=jsonb_set(summary,'{kinds}','{"quarry":1}'::jsonb) WHERE user_id=2`)
	require.NoError(t, err)
	towns, err := s.store.RegionTowns(t.Context())
	require.NoError(t, err)
	p, err := s.ensureAtlas(t.Context(), towns)
	require.NoError(t, err)
	require.NotNil(t, p)
	// Controlled private deposits make privacy/arrival assertions independent of geological odds.
	copy := *p
	copy.Deposits = []AtlasReserve{
		{strings.Repeat("a", 32), "stone", AtlasCell{54, 54}, 2300, 2, false},
		{strings.Repeat("b", 32), "stone", AtlasCell{85, 85}, 4300, 4, false},
		{strings.Repeat("c", 32), "iron", AtlasCell{120, 120}, 5300, 5, false},
	}
	require.NoError(t, copy.validate())
	raw, err := json.Marshal(copy)
	require.NoError(t, err)
	sum := sha256.Sum256(raw)
	_, err = db.Exec(`UPDATE town_world_profiles SET profile=$1,sha256=$2 WHERE id=1`, raw, hex.EncodeToString(sum[:]))
	require.NoError(t, err)
	s.atlas = &copy
	require.NoError(t, s.surveyAtlas(t.Context(), &copy, towns))
	return s, db, ids, &copy
}

func TestAtlasPersistedWorldConcurrentCreationAndChecksum(t *testing.T) {
	s, db, _ := atomicFixture(t)
	s.cfg.WorldEnabled = true
	s.cfg.Secret = []byte("synthetic-concurrent-world")
	towns, err := s.store.RegionTowns(t.Context())
	require.NoError(t, err)
	var before string
	require.NoError(t, db.QueryRow(`SELECT md5(string_agg(encode(save_gz,'hex'),'' ORDER BY user_id)) FROM towns`).Scan(&before))
	other := NewService(db, Config{})
	other.cfg.WorldEnabled = true
	other.cfg.Secret = []byte("a-different-startup-secret-must-not-reroll-an-existing-world")
	var wg sync.WaitGroup
	answers := make(chan *AtlasProfile, 2)
	failures := make(chan error, 2)
	for _, svc := range []*Service{s, other} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			p, err := svc.ensureAtlas(context.Background(), towns)
			answers <- p
			failures <- err
		}()
	}
	wg.Wait()
	close(answers)
	close(failures)
	for err := range failures {
		require.NoError(t, err)
	}
	var first *AtlasProfile
	for p := range answers {
		require.NotNil(t, p)
		if first == nil {
			first = p
		} else {
			require.Equal(t, first, p)
		}
	}
	var count int
	require.NoError(t, db.QueryRow(`SELECT count(*) FROM town_world_profiles`).Scan(&count))
	require.Equal(t, 1, count)
	var after string
	require.NoError(t, db.QueryRow(`SELECT md5(string_agg(encode(save_gz,'hex'),'' ORDER BY user_id)) FROM towns`).Scan(&after))
	require.Equal(t, before, after)
	_, err = db.Exec(`UPDATE town_world_profiles SET sha256=repeat('0',64)`)
	require.NoError(t, err)
	_, err = s.store.loadAtlas(t.Context())
	require.ErrorContains(t, err, "checksum")
	require.NoError(t, db.QueryRow(`SELECT count(*) FROM town_world_profiles`).Scan(&count))
	require.Equal(t, 1, count, "a corrupt world is refused, never regenerated")
}

func TestAtlasProtectsPlacedTownBeforeItsFirstSave(t *testing.T) {
	s, db, _ := atomicFixture(t)
	s.cfg.WorldEnabled = true
	s.cfg.Secret = []byte("synthetic-unfounded-town-key")
	_, err := db.Exec(`UPDATE towns SET region_x=47,region_y=0,save_gz=NULL WHERE user_id=4`)
	require.NoError(t, err)
	towns, err := s.store.RegionTowns(t.Context())
	require.NoError(t, err)
	p, err := s.ensureAtlas(t.Context(), towns)
	require.NoError(t, err)
	require.Contains(t, p.Protected, AtlasCell{95, 48})
	require.True(t, p.foundingAllowed()(47, 0))
	route, err := p.route(AtlasCell{95, 48}, AtlasCell{72, 72}, "downpour")
	require.NoError(t, err)
	require.NotNil(t, route.Hours)
	var remainsUnfounded bool
	require.NoError(t, db.QueryRow(`SELECT save_gz IS NULL FROM towns WHERE user_id=4`).Scan(&remainsUnfounded))
	require.True(t, remainsUnfounded, "geography must not create or replace a saved island")
}

func TestAtlasTimedGiftAndCompletedTradeKnowledgeStayPrivate(t *testing.T) {
	s, db, ids, p := atlasFixture(t)
	ctx := t.Context()
	at := time.Now().UTC()
	s.now = func() time.Time { return at }
	view, err := s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.True(t, view.Ready)
	require.Len(t, view.Atlas.Deposits, 1)
	setTestWarehouseStock(t, s.store, 2, map[string]int{"stone": 20})
	const key = "atlas-timed-gift-retry-0001"
	require.NoError(t, s.dispatchGoods(ctx, 2, ids[1], GoodAmount{"stone", 3}, GoodAmount{}, key, "gift", "gift", true, giftGain))
	require.Equal(t, 17, savedStock(t, s.store, 2, "stone"))
	require.NoError(t, s.dispatchGoods(ctx, 2, ids[1], GoodAmount{"stone", 3}, GoodAmount{}, key, "gift", "gift", true, giftGain))
	require.Equal(t, 17, savedStock(t, s.store, 2, "stone"), "an uncertain retry cannot debit twice")
	var arrival time.Time
	var n int
	require.NoError(t, db.QueryRow(`SELECT arrives_at FROM town_transfer_journeys WHERE user_id=1`).Scan(&arrival))
	require.True(t, arrival.After(at))
	require.NoError(t, db.QueryRow(`SELECT count(*) FROM town_transfer_journeys`).Scan(&n))
	require.Equal(t, 1, n)
	pending, err := s.store.PendingDeliveries(ctx, 1, arrival.Add(-time.Second))
	require.NoError(t, err)
	require.Empty(t, pending, "the existing ag15 outbox reader cannot credit goods before arrival")
	shipments, err := s.store.IncomingShipments(ctx, 1, at)
	require.NoError(t, err)
	require.Len(t, shipments, 1)
	require.Equal(t, "travelling", shipments[0].State)
	require.NotNil(t, shipments[0].ArrivesAt)
	towns, err := s.store.RegionTowns(ctx)
	require.NoError(t, err)
	require.NoError(t, s.surveyAtlas(ctx, p, towns))
	view, err = s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Deposits, 1, "dispatch alone must not reveal a counterpart's resource")
	at = arrival.Add(time.Second)
	pending, err = s.store.PendingDeliveries(ctx, 1, at)
	require.NoError(t, err)
	require.Len(t, pending, 1)
	row, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	out, save := creditAnswer(t, row, "stone", 3, []DeliveryReceipt{{ID: pending[0].ID, Amount: 3}})
	require.NoError(t, commitCredit(ctx, s.store, row, out, save, pending))
	view, err = s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Deposits, 2, "resource knowledge commits with receipt; no hourly survey or GET write is needed")
	var traded AtlasDepositView
	for _, d := range view.Atlas.Deposits {
		if d.Knowledge == "traded" {
			traded = d
		}
	}
	require.Nil(t, traded.At)
	require.NotNil(t, traded.Area)
	require.Equal(t, [2]string{"medium", "rich"}, traded.Band)
	encoded, err := json.Marshal(view)
	require.NoError(t, err)
	for _, forbidden := range []string{"quantity", "seed", "email", "userId", strings.Repeat("c", 32), ":4300", ":5300"} {
		require.NotContains(t, string(encoded), forbidden)
	}
	admin, err := s.WorldAtlas(ctx, 0, true)
	require.NoError(t, err)
	require.Len(t, admin.Atlas.Deposits, 3)
	adminJSON, err := json.Marshal(admin)
	require.NoError(t, err)
	require.NotContains(t, string(adminJSON), "quantity")
}

func TestAtlasClosedJourneyRollsBackAllDispatchEffects(t *testing.T) {
	s, db, ids, p := atlasFixture(t)
	ctx := t.Context()
	copy := *p
	copy.Terrain = append([]string(nil), p.Terrain...)
	for i := range copy.Terrain {
		copy.Terrain[i] = "sea"
	}
	copy.Roads = nil
	copy.Rivers = nil
	copy.Protected = nil
	s.atlas = &copy
	before := savedStock(t, s.store, 1, "wool")
	err := s.dispatchGoods(ctx, 1, ids[2], GoodAmount{"wool", 3}, GoodAmount{}, "atlas-closed-route-0001", "gift", "gift", true, giftGain)
	var refused *DealingError
	require.ErrorAs(t, err, &refused)
	require.Equal(t, "routeClosed", refused.Reason)
	require.Equal(t, before, savedStock(t, s.store, 1, "wool"))
	for _, table := range []string{"town_transfers", "town_transfer_deliveries", "town_transfer_journeys", "town_region_links", "town_relations"} {
		var n int
		require.NoError(t, db.QueryRow("SELECT count(*) FROM "+table).Scan(&n))
		require.Zero(t, n, table)
	}
}

func TestAtlasReceiptKnowledgeFailureRollsBackCreditAndRetry(t *testing.T) {
	s, db, ids, _ := atlasFixture(t)
	db.SetMaxOpenConns(1)
	s.atlas = nil // Receipt learning must use its transaction even with a cold cache/full pool.
	ctx := t.Context()
	setTestWarehouseStock(t, s.store, 2, map[string]int{"stone": 20})
	require.NoError(t, s.dispatchGoods(ctx, 2, ids[1], GoodAmount{"stone", 3}, GoodAmount{}, "atlas-credit-failure-001", "gift", "gift", true, giftGain))
	var arrival time.Time
	require.NoError(t, db.QueryRow(`SELECT arrives_at FROM town_transfer_journeys WHERE user_id=1`).Scan(&arrival))
	s.now = func() time.Time { return arrival.Add(time.Second) }
	pending, err := s.store.PendingDeliveries(ctx, 1, s.now())
	require.NoError(t, err)
	require.Len(t, pending, 1)
	row, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	out, save := creditAnswer(t, row, "stone", 3, []DeliveryReceipt{{ID: pending[0].ID, Amount: 3}})
	_, err = db.Exec(`CREATE FUNCTION reject_atlas_learning() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic knowledge failure';END $$;
	 CREATE TRIGGER reject_atlas_learning BEFORE INSERT ON town_atlas_knowledge FOR EACH ROW EXECUTE FUNCTION reject_atlas_learning()`)
	require.NoError(t, err)
	require.ErrorContains(t, commitCredit(ctx, s.store, row, out, save, pending), "synthetic knowledge failure")
	after, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, row.Version, after.Version)
	require.Equal(t, row.SaveGz, after.SaveGz)
	var delivered int
	require.NoError(t, db.QueryRow(`SELECT delivered FROM town_transfer_deliveries WHERE id=$1`, pending[0].ID).Scan(&delivered))
	require.Zero(t, delivered)
	_, err = db.Exec(`DROP TRIGGER reject_atlas_learning ON town_atlas_knowledge;DROP FUNCTION reject_atlas_learning()`)
	require.NoError(t, err)
	require.NoError(t, commitCredit(ctx, s.store, row, out, save, pending))
	require.ErrorIs(t, commitCredit(ctx, s.store, row, out, save, pending), ErrTownChanged)
	view, err := s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Deposits, 2)
}

func TestAtlasTwoLegBarterHoldsEachArrivalAndConfirmsTogether(t *testing.T) {
	s, db, ids, _ := atlasFixture(t)
	ctx := t.Context()
	setTestWarehouseStock(t, s.store, 2, map[string]int{"stone": 20})
	offer, err := s.OfferBarter(ctx, 1, ids[2], GoodAmount{"fish", 10}, GoodAmount{"stone", 3}, "atlas-barter-offer-001")
	require.NoError(t, err)
	require.NoError(t, s.AnswerOffer(ctx, 2, offer.ID, "accept", "atlas-barter-accept-001"))
	require.NoError(t, s.AnswerOffer(ctx, 2, offer.ID, "accept", "atlas-barter-accept-001"))
	require.Equal(t, 17, savedStock(t, s.store, 2, "stone"))
	var count int
	require.NoError(t, db.QueryRow(`SELECT count(*) FROM town_transfer_journeys WHERE transfer_id=$1`, offer.ID).Scan(&count))
	require.Equal(t, 2, count)
	var arrival time.Time
	require.NoError(t, db.QueryRow(`SELECT max(arrives_at) FROM town_transfer_journeys WHERE transfer_id=$1`, offer.ID).Scan(&arrival))
	s.now = func() time.Time { return arrival.Add(time.Second) }
	for _, user := range []int64{1, 2} {
		pending, e := s.store.PendingDeliveries(ctx, user, s.now())
		require.NoError(t, e)
		require.Len(t, pending, 1)
		row, e := s.store.Town(ctx, user)
		require.NoError(t, e)
		amount := pending[0].Amount
		if user == 1 {
			amount = 1
		} // A full warehouse accepts only part of the first leg.
		out, save := creditAnswer(t, row, pending[0].Good, amount, []DeliveryReceipt{{ID: pending[0].ID, Amount: amount}})
		require.NoError(t, commitCredit(ctx, s.store, row, out, save, pending))
	}
	view, err := s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Deposits, 1, "a partially received barter reveals nothing")
	pending, err := s.store.PendingDeliveries(ctx, 1, time.Now().Add(30*24*time.Hour))
	require.NoError(t, err)
	require.Len(t, pending, 1)
	require.Equal(t, 2, pending[0].Amount)
	row, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	out, save := creditAnswer(t, row, "stone", 2, []DeliveryReceipt{{ID: pending[0].ID, Amount: 2}})
	require.NoError(t, commitCredit(ctx, s.store, row, out, save, pending))
	view, err = s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Deposits, 2)
	var state string
	require.NoError(t, db.QueryRow(`SELECT state FROM town_transfers WHERE id=$1`, offer.ID).Scan(&state))
	require.Equal(t, "confirmed", state)
}

// Optional exported evidence contains only this synthetic fixture, never a connected customer's data.
func TestAtlasPublicContractFixture(t *testing.T) {
	s, db, ids := atomicFixture(t)
	s.cfg.WorldEnabled = true
	s.cfg.Secret = []byte("synthetic-full-atlas-fixture-key")
	_, err := db.Exec(`UPDATE towns SET region_x=40,region_y=40 WHERE user_id=2`)
	require.NoError(t, err)
	towns, err := s.store.RegionTowns(t.Context())
	require.NoError(t, err)
	p, err := s.ensureAtlas(t.Context(), towns)
	require.NoError(t, err)
	require.NoError(t, s.surveyAtlas(t.Context(), p, towns))
	me, err := s.WorldAtlas(t.Context(), 1, false)
	require.NoError(t, err)
	admin, err := s.WorldAtlas(t.Context(), 0, true)
	require.NoError(t, err)
	require.Greater(t, len(admin.Atlas.Deposits), 50, "render evidence includes the generator's actual resource density")
	route, err := s.WorldRoute(t.Context(), 1, ids[2])
	require.NoError(t, err)
	require.NotNil(t, route.Hours)
	raw, err := json.Marshal(map[string]any{"customer": me, "admin": admin, "route": route})
	require.NoError(t, err)
	require.NotContains(t, string(raw), "quantity")
	require.NotContains(t, string(raw), "email")
	if path := os.Getenv("TOWN_ATLAS_EVIDENCE_OUTPUT"); path != "" {
		require.NoError(t, os.WriteFile(path, raw, 0600))
	}
}
