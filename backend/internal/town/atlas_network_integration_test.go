package town

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// seaPortTowns: towns 1 and 2 each on an island of their own, the sea all round and between them (no road joins
// them), each planning a port and an airfield; the service's clock stopped at `at`.
func seaPortTowns(t *testing.T) (s *Service, db *sql.DB, ids map[int64]string, a, b AtlasCell, world *AtlasProfile, at time.Time) {
	t.Helper()
	s, db, ids, p := atlasFixture(t)
	ctx := t.Context()
	at = time.Now().UTC()
	s.now = func() time.Time { return at }
	towns, err := s.store.RegionTowns(ctx)
	require.NoError(t, err)
	cells := map[int64]AtlasCell{}
	for _, town := range towns {
		if c, ok := atlasTownCell(town); ok {
			cells[town.UserID] = c
		}
	}
	a, b = cells[1], cells[2]
	require.NotEqual(t, a, b)
	// Each town on its own island, the sea all round and between them: no road joins them.
	sea := *p
	world = &sea
	world.Terrain = append([]string(nil), p.Terrain...)
	world.Rivers, world.Roads = nil, nil
	near := func(c, town AtlasCell) bool {
		return math.Abs(float64(c[0]-town[0])) <= 2 && math.Abs(float64(c[1]-town[1])) <= 2
	}
	for i := range world.Terrain {
		c := atlasCell(i)
		world.Terrain[i] = "sea"
		if near(c, a) || near(c, b) {
			world.Terrain[i] = "plain"
		}
	}
	for _, c := range world.Protected {
		world.Terrain[atlasIndex(c)] = "plain"
	}
	require.NoError(t, world.validate())
	raw, err := json.Marshal(world)
	require.NoError(t, err)
	sum := sha256.Sum256(raw)
	_, err = db.Exec(`UPDATE town_world_profiles SET profile=$1,sha256=$2 WHERE id=1`, raw, hex.EncodeToString(sum[:]))
	require.NoError(t, err)
	s.atlas = world
	// Both towns plan a port and an airfield (their land summaries, as the engine writes them).
	land := `{"kind":"coast","blocked":0.2,"coast":true,"bridges":0,"water":{"kind":"port","on":"sea","berths":2,"quay":13,"outer":false,"narrowest":3,"vessel":7},"air":{"kind":"airfield","length":48,"outer":true}}`
	_, err = db.Exec(`UPDATE towns SET summary=jsonb_set(summary,'{land}',$1::jsonb) WHERE user_id IN (1,2)`, land)
	require.NoError(t, err)
	return s, db, ids, a, b, world, at
}

// 水陆空 end to end: two towns with a strait between them (no road), each with a port and an airfield. A real
// gift goes by ship (the cheapest way that arrives within the day), its freight is paid from the sender's own
// coins, and the journey reaches both towns' pages and the atlas with its way and bearing.
func TestAtlasShipsAcrossTheSeaBetweenPortTowns(t *testing.T) {
	s, db, ids, a, b, world, at := seaPortTowns(t)
	ctx := t.Context()
	// The sea cuts the road; it is open to ships: the shipment goes by ship.
	route, err := world.route(b, a, "clear")
	require.NoError(t, err)
	require.Nil(t, route.Hours, "no road across the sea")

	setTestWarehouseStock(t, s.store, 2, map[string]int{"stone": 20})
	require.NoError(t, s.dispatchGoods(ctx, 2, ids[1], GoodAmount{"stone", 8}, GoodAmount{}, "atlas-network-ship-0001", "gift", "gift", true, giftGain))
	var rawRoute []byte
	var model string
	var departed, arrives time.Time
	require.NoError(t, db.QueryRow(`SELECT model,route,departed_at,arrives_at FROM town_transfer_journeys WHERE user_id=1`).Scan(&model, &rawRoute, &departed, &arrives))
	var shipped AtlasRoute
	require.NoError(t, json.Unmarshal(rawRoute, &shipped))
	require.Equal(t, atlasNetworkModel, model)
	require.Equal(t, "ship", shipped.Mode)
	require.Len(t, shipped.Legs, 3, "lorry to the quay, the ship, lorry from the quay")
	require.Equal(t, "ship", shipped.Legs[1].Mode)
	require.Positive(t, shipped.Freight)
	require.Equal(t, 400, shipped.Load)
	require.Equal(t, 1, shipped.Trips)
	require.Equal(t, "freighter", shipped.Vessel, "two ports: the freighter")
	require.Equal(t, 8, shipped.Amount)
	require.True(t, arrives.After(departed))
	require.InDelta(t, *shipped.Hours, arrives.Sub(departed).Hours(), 1.0/60+1e-9)

	// The atlas shows it to both towns, by way; the town pages get it for the craft, with the other town's bearing.
	view, err := s.WorldAtlas(ctx, 1, false)
	require.NoError(t, err)
	require.Len(t, view.Atlas.Journeys, 1)
	require.Equal(t, "ship", view.Atlas.Journeys[0].Mode)
	require.False(t, view.Atlas.Journeys[0].Out)
	require.Equal(t, "freighter", view.Atlas.Journeys[0].Vessel)
	require.Len(t, view.Atlas.Journeys[0].Legs, 3)
	require.Equal(t, []bool{false, true, false}, []bool{view.Atlas.Journeys[0].Legs[0].Moves, view.Atlas.Journeys[0].Legs[1].Moves, view.Atlas.Journeys[0].Legs[2].Moves}, "the craft moves only at sea")
	// An island world without rivers or roads still sends its layers, empty.
	layers, err := json.Marshal(view.Atlas)
	require.NoError(t, err)
	require.Contains(t, string(layers), `"rivers":[]`)
	require.Contains(t, string(layers), `"roads":[]`)
	senderView, err := s.WorldAtlas(ctx, 2, false)
	require.NoError(t, err)
	require.Len(t, senderView.Atlas.Journeys, 1)
	require.True(t, senderView.Atlas.Journeys[0].Out)
	in, err := s.store.Journeys(ctx, 1, at)
	require.NoError(t, err)
	require.Len(t, in, 1)
	require.Equal(t, "ship", in[0].Mode)
	require.False(t, in[0].Out)
	require.Equal(t, []JourneyCargo{{Good: "stone", Amount: 8}}, in[0].Cargo, "what it carries")
	require.Equal(t, "freighter", in[0].Vessel)
	require.Equal(t, 400, in[0].Load)
	require.Equal(t, 1, in[0].Trips)
	require.Equal(t, shipped.Freight, in[0].Freight)
	require.Equal(t, shipped.Paid, in[0].Paid)
	// The ship's own leg inside the journey: after the lorry and loading, before the unloading.
	require.NotNil(t, in[0].MovesAt)
	require.NotNil(t, in[0].MovedAt)
	require.True(t, in[0].MovesAt.After(in[0].DepartsAt) && in[0].MovedAt.After(*in[0].MovesAt) && in[0].ArrivesAt.After(*in[0].MovedAt))
	lead := shipped.Legs[0].Hours / (shipped.Legs[0].Hours + shipped.Legs[1].Hours + shipped.Legs[2].Hours)
	require.InDelta(t, lead, in[0].MovesAt.Sub(in[0].DepartsAt).Seconds()/in[0].ArrivesAt.Sub(in[0].DepartsAt).Seconds(), 1e-6)
	require.InDelta(t, math.Atan2(float64(b[1]-a[1]), float64(b[0]-a[0])), in[0].Bearing, 0.35, "towards the sender, across the sea")
	out, err := s.store.Journeys(ctx, 2, at)
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.True(t, out[0].Out)
	// The route inspection answers in the network's model: by sea, the way a shipment takes, with every way open.
	s.cfg.WorldEnabled = true
	inspect, err := s.WorldRoute(ctx, 2, ids[1])
	require.NoError(t, err)
	require.Equal(t, atlasNetworkModel, inspect.Model)
	require.NotNil(t, inspect.Hours)
	require.Contains(t, []string{"ship", "air"}, inspect.Mode)
	modes := map[string]bool{}
	for _, w := range inspect.Ways {
		modes[w.Mode] = true
	}
	require.True(t, modes["ship"])
	require.False(t, modes["cart"], "no road across the sea")
	shipments, err := s.store.IncomingShipments(ctx, 1, at)
	require.NoError(t, err)
	require.NotEmpty(t, shipments)
	require.Equal(t, "ship", shipments[0].Mode)
	t.Logf("route example: %d cells by %s, %.2f h, freight %d coins (paid %d), load %d per trip", len(shipped.Cells), shipped.Mode, *shipped.Hours, shipped.Freight, shipped.Paid, shipped.Load)
}

// A barter across the sea goes as two legs, one to each town. Both towns' pages (`Journeys`) and both towns' atlas
// (`WorldAtlas`, `AtlasJourneys`) name each leg by its transfer and its way, the same from either side, and never by a
// customer's internal number (the leg was named "<transfer>:<recipient users.id>", exporting the other customer's id).
func TestJourneyLegsAreNamedByTheirWayNotTheirRecipient(t *testing.T) {
	s, db, ids, _, _, _, at := seaPortTowns(t)
	ctx := t.Context()
	// A calm day at both towns, so the sea is open both ways (the weather is drawn by the day and the place).
	towns, err := s.store.RegionTowns(ctx)
	require.NoError(t, err)
	calm := false
	for d := 0; d < 120 && !calm; d++ {
		day := at.Add(time.Duration(d) * 24 * time.Hour)
		s.now = func() time.Time { return day }
		calm = true
		for i := range towns {
			if (towns[i].UserID == 1 || towns[i].UserID == 2) && s.atlasWeather(&towns[i]) != "clear" {
				calm = false
			}
		}
		if calm {
			at = day
		}
	}
	require.True(t, calm, "a calm day within four months")
	setTestWarehouseStock(t, s.store, 1, map[string]int{"fish": 30})
	setTestWarehouseStock(t, s.store, 2, map[string]int{"stone": 20})
	offer, err := s.OfferBarter(ctx, 1, ids[2], GoodAmount{"fish", 10}, GoodAmount{"stone", 3}, "sea-barter-offer-0001")
	require.NoError(t, err)
	require.NoError(t, s.AnswerOffer(ctx, 2, offer.ID, "accept", "sea-barter-accept-0001"))
	var legs int
	require.NoError(t, db.QueryRow(`SELECT count(*) FROM town_transfer_journeys WHERE transfer_id=$1 AND route->>'mode' IN ('barge','ship','air')`, offer.ID).Scan(&legs))
	require.Equal(t, 2, legs, "both legs go by water or air")
	to, back := offer.ID+":to", offer.ID+":from"
	for _, user := range []int64{1, 2} {
		// The town page's reader.
		page, err := s.store.Journeys(ctx, user, at)
		require.NoError(t, err)
		require.Len(t, page, 2, "both legs on town %d's page", user)
		// The atlas, through the service as the API serves it.
		view, err := s.WorldAtlas(ctx, user, false)
		require.NoError(t, err)
		require.Len(t, view.Atlas.Journeys, 2, "both legs on town %d's atlas", user)
		byOut := map[bool]string{}
		for _, j := range page {
			byOut[j.Out] = j.ID
		}
		atlasByOut := map[bool]string{}
		for _, j := range view.Atlas.Journeys {
			atlasByOut[j.Out] = j.ID
		}
		// The leg to the addressee (town 2) is ":to" from either side; the leg back to the sender (town 1) is ":from".
		if user == 1 {
			require.Equal(t, map[bool]string{true: to, false: back}, byOut)
		} else {
			require.Equal(t, map[bool]string{true: back, false: to}, byOut)
		}
		require.Equal(t, byOut, atlasByOut, "the same names on the page and the map")
		// No customer's internal number anywhere in either reader's output.
		raw, err := json.Marshal(map[string]any{"page": page, "atlas": view.Atlas.Journeys})
		require.NoError(t, err)
		for _, id := range []int64{1, 2} {
			require.NotContains(t, string(raw), fmt.Sprintf(`:%d"`, id))
		}
		for _, j := range page {
			require.True(t, strings.HasPrefix(j.ID, offer.ID+":"))
		}
	}
}
