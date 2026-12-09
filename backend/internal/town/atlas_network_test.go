package town

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

// A coast running north–south at x = 90 (sea east of it), a river along y = 50 from x = 20 to the sea, plains elsewhere.
func networkWorld(t *testing.T) AtlasProfile {
	// A generated world (its counties and checks), its land redrawn for the test.
	p, err := generateAtlas([]byte("network-test-world-key-0123456789"), nil)
	require.NoError(t, err)
	synthetic := syntheticWorld(func(x, y int) string {
		if x >= 90 {
			return "sea"
		}
		return "plain"
	})
	p.Terrain, p.Elevation, p.Protected, p.Roads = synthetic.Terrain, synthetic.Elevation, nil, nil
	// The land falls eastwards to the sea, so the river drains downhill.
	for i := range p.Elevation {
		p.Elevation[i] = math.Max(0.01, 0.9-float64(atlasCell(i)[0])*0.006)
	}
	river := AtlasPath{}
	for x := 20; x < 90; x++ {
		river = append(river, AtlasCell{x, 50})
	}
	p.Rivers = []AtlasPath{river}
	return p
}

func TestNetworkOffersEachWayTheLandAllows(t *testing.T) {
	p := networkWorld(t)
	wharf := &LandWaterTerminal{Kind: "wharf", On: "river", Berths: 1, Quay: 8, Narrowest: 4, Vessel: 3.8}
	port := &LandWaterTerminal{Kind: "port", On: "sea", Berths: 2, Quay: 13, Narrowest: 3, Vessel: 7}
	strip := &LandAirTerminal{Kind: "airstrip", Length: 28}
	field := &LandAirTerminal{Kind: "airfield", Length: 48, Outer: true}

	// Two river towns: road and barge; no air without two airfields.
	opts, err := p.journeyOptions(AtlasCell{30, 52}, AtlasCell{70, 52}, TownTerminals{Water: wharf}, TownTerminals{Water: wharf}, 30, "clear")
	require.NoError(t, err)
	modes := map[string]AtlasRoute{}
	for _, o := range opts {
		modes[o.Mode] = o
		require.Equal(t, atlasNetworkModel, o.Model)
		require.NotNil(t, o.Hours)
		require.Len(t, o.Legs, len(o.Legs))
	}
	require.Contains(t, modes, "cart")
	require.Contains(t, modes, "barge")
	require.NotContains(t, modes, "air")
	require.Greater(t, modes["barge"].Load, modes["cart"].Load, "a barge carries more")
	require.Less(t, modes["barge"].Freight, modes["cart"].Freight, "and costs less a unit")
	require.Equal(t, 2, modes["cart"].Trips, "thirty units are two cartloads")
	require.Equal(t, 1, modes["barge"].Trips)
	require.Len(t, modes["barge"].Legs, 3, "lorry to the quay, the barge, lorry from the quay")

	// Two coast towns with ports and airfields: ship and air too; air is fastest and dearest.
	opts, err = p.journeyOptions(AtlasCell{88, 10}, AtlasCell{88, 120}, TownTerminals{Water: port, Air: field}, TownTerminals{Water: port, Air: field}, 10, "clear")
	require.NoError(t, err)
	modes = map[string]AtlasRoute{}
	for _, o := range opts {
		modes[o.Mode] = o
	}
	require.Contains(t, modes, "ship")
	require.Contains(t, modes, "air")
	require.Less(t, *modes["air"].Hours, *modes["ship"].Hours)
	require.Less(t, *modes["air"].Hours, *modes["cart"].Hours)
	require.Greater(t, modes["air"].Freight, modes["ship"].Freight)
	require.Equal(t, opts[0].Mode, "air", "ways come quickest first")

	// A light aircraft at an airstrip carries a fraction of a freighter's load.
	opts, err = p.journeyOptions(AtlasCell{30, 30}, AtlasCell{70, 30}, TownTerminals{Air: strip}, TownTerminals{Air: field}, 20, "clear")
	require.NoError(t, err)
	for _, o := range opts {
		if o.Mode == "air" {
			require.Equal(t, 8, o.Load)
			require.Equal(t, 3, o.Trips)
		}
	}
}

// The craft is the smaller quay's: a landing's sampan carries a landing's loads whatever the port at the other end.
func TestNetworkLoadsFollowTheQuaysCraft(t *testing.T) {
	p := networkWorld(t)
	jetty := &LandWaterTerminal{Kind: "jetty", On: "sea", Berths: 1, Quay: 5, Vessel: 1.6}
	wharf := &LandWaterTerminal{Kind: "wharf", On: "sea", Berths: 1, Quay: 8, Vessel: 5.2}
	port := &LandWaterTerminal{Kind: "port", On: "sea", Berths: 2, Quay: 13, Vessel: 7}
	ship := func(a, b *LandWaterTerminal) AtlasRoute {
		opts, err := p.journeyOptions(AtlasCell{88, 10}, AtlasCell{88, 120}, TownTerminals{Water: a}, TownTerminals{Water: b}, 30, "clear")
		require.NoError(t, err)
		for _, o := range opts {
			if o.Mode == "ship" {
				require.Equal(t, 30, o.Amount)
				return o
			}
		}
		t.Fatal("no way by sea")
		return AtlasRoute{}
	}
	small := ship(jetty, port)
	require.Equal(t, "sampan", small.Vessel)
	require.Equal(t, 12, small.Load)
	require.Equal(t, 3, small.Trips, "thirty units are three sampan loads")
	mid := ship(wharf, port)
	require.Equal(t, "coaster", mid.Vessel)
	require.Equal(t, 250, mid.Load)
	big := ship(port, port)
	require.Equal(t, "freighter", big.Vessel)
	require.Equal(t, 400, big.Load)
	require.Equal(t, 1, big.Trips)
	require.Less(t, big.Freight, small.Freight, "a freighter's loads go cheaper than a sampan's")
	river := &LandWaterTerminal{Kind: "wharf", On: "river", Vessel: 3.8}
	opts, err := p.journeyOptions(AtlasCell{30, 52}, AtlasCell{70, 52}, TownTerminals{Water: river}, TownTerminals{Water: river}, 30, "clear")
	require.NoError(t, err)
	for _, o := range opts {
		if o.Mode == "barge" {
			require.Equal(t, "barge", o.Vessel)
			require.Equal(t, 150, o.Load)
		}
	}
}

func TestNetworkWeatherClosesWays(t *testing.T) {
	p := networkWorld(t)
	port := &LandWaterTerminal{Kind: "port", On: "sea", Berths: 2, Quay: 13, Vessel: 7}
	field := &LandAirTerminal{Kind: "airfield", Length: 48}
	a, b := TownTerminals{Water: port, Air: field}, TownTerminals{Water: port, Air: field}
	for weather, closed := range map[string][]string{"typhoon": {"ship", "air"}, "gale": {"ship", "air"}, "snow": {"air"}, "downpour": {"air"}} {
		opts, err := p.journeyOptions(AtlasCell{88, 10}, AtlasCell{88, 120}, a, b, 10, weather)
		require.NoError(t, err)
		for _, o := range opts {
			require.NotContains(t, closed, o.Mode, "%s closes %s", weather, o.Mode)
		}
	}
	// A flood closes the rivers to barges.
	wharf := &LandWaterTerminal{Kind: "wharf", On: "river", Vessel: 3.8}
	opts, err := p.journeyOptions(AtlasCell{30, 52}, AtlasCell{70, 52}, TownTerminals{Water: wharf}, TownTerminals{Water: wharf}, 10, "downpour")
	require.NoError(t, err)
	for _, o := range opts {
		require.NotEqual(t, "barge", o.Mode)
	}
}

func TestChooseJourneyTakesTheCheapestThatArrivesWithinADay(t *testing.T) {
	h := func(v float64) *float64 { return &v }
	opts := []AtlasRoute{{Mode: "air", Hours: h(2), Freight: 90}, {Mode: "cart", Hours: h(9), Freight: 17}, {Mode: "barge", Hours: h(13), Freight: 12}}
	got, ok := chooseJourney(opts, "auto")
	require.True(t, ok)
	require.Equal(t, "barge", got.Mode)
	got, _ = chooseJourney(opts, "air")
	require.Equal(t, "air", got.Mode, "a named way is taken when open")
	slow := []AtlasRoute{{Mode: "cart", Hours: h(30), Freight: 17}, {Mode: "barge", Hours: h(40), Freight: 12}}
	got, _ = chooseJourney(slow, "auto")
	require.Equal(t, "cart", got.Mode, "none within a day: the quickest")
	_, ok = chooseJourney(nil, "auto")
	require.False(t, ok)
}

func TestFreightIsPaidFromTheSendersTreasuryAsFarAsItGoes(t *testing.T) {
	save := func(coins float64) []byte {
		file := map[string]any{"format": "inkline-town/save", "version": 12, "agCompatibility": map[string]any{"version": 1, "minimumWriter": saveWriterVersion},
			"world": map[string]any{"resources": map[string]any{"Town/Treasury": map[string]any{"coins": coins}}, "entities": []any{}}}
		raw, err := json.Marshal(file)
		require.NoError(t, err)
		var buf bytes.Buffer
		zw := gzip.NewWriter(&buf)
		_, err = zw.Write(raw)
		require.NoError(t, err)
		require.NoError(t, zw.Close())
		return buf.Bytes()
	}
	coinsOf := func(gz []byte) float64 {
		z, err := gzip.NewReader(bytes.NewReader(gz))
		require.NoError(t, err)
		var file struct {
			World struct {
				Resources struct {
					Treasury struct {
						Coins float64 `json:"coins"`
					} `json:"Town/Treasury"`
				} `json:"resources"`
			} `json:"world"`
		}
		require.NoError(t, json.NewDecoder(z).Decode(&file))
		return file.World.Resources.Treasury.Coins
	}
	next, summary, paid, err := debitSavedCoins(save(100), []byte(`{"coins":100}`), 30)
	require.NoError(t, err)
	require.Equal(t, 30, paid)
	require.Equal(t, 70., coinsOf(next))
	require.JSONEq(t, `{"coins":70}`, string(summary))
	next, _, paid, err = debitSavedCoins(save(12), []byte(`{}`), 30)
	require.NoError(t, err)
	require.Equal(t, 12, paid, "as much as the treasury holds")
	require.Equal(t, 0., coinsOf(next))
	_, _, paid, err = debitSavedCoins(save(0), nil, 30)
	require.NoError(t, err)
	require.Zero(t, paid)
}
