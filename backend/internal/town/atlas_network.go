package town

// 水陆空 as one network (owner, 9 December 2026: "the water and sea requires 水路运输 and 空运 designs too ...
// otherwise it will not make sense"). A shipment between two towns goes by one of four ways their land allows:
//
//   - by road (陆运): carts and lorries on the atlas's own route, always open unless the weather closes it;
//   - by barge (内河): between two quays on rivers and lakes the atlas joins, slow but carrying much;
//   - by ship (海运): between two sea quays over open sea, quicker and carrying most;
//   - by air (空运): between two airstrips or airfields, fastest, carrying little, dearest.
//
// Each way has its time (handling at both ends, the hand to and from the quay or apron by lorry, and the way
// itself), its load per trip and its freight in the town's own coins (never anything paid). A town's quay and
// airfield come from its land plan (summary.land, town/src/landplan.ts). The sender pays the freight from its
// treasury, as much as it has; a shipment always goes.
//
// Units are the atlas's own: cells and game hours, not a survey.

import (
	"bytes"
	"compress/gzip"
	"container/heap"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"sort"
)

const atlasNetworkModel = "ag-network-1"

// AtlasLeg is one stretch of a journey: the hand by lorry to a quay or apron, the way itself, the hand back.
type AtlasLeg struct {
	Mode  string    `json:"mode"`
	Cells AtlasPath `json:"cells,omitempty"`
	Hours float64   `json:"hours"`
}

// TownTerminals are what a town can ship from: its quay and its airfield (nil without).
type TownTerminals struct {
	Water *LandWaterTerminal
	Air   *LandAirTerminal
}

func terminalsOf(summary json.RawMessage) TownTerminals {
	var s Summary
	if len(summary) == 0 || json.Unmarshal(summary, &s) != nil {
		return TownTerminals{}
	}
	return terminalsFrom(s)
}

func terminalsFrom(s Summary) TownTerminals {
	if s.Land == nil {
		return TownTerminals{}
	}
	return TownTerminals{Water: s.Land.Water, Air: s.Land.Air}
}

// transportMode is a way's load per trip and freight: a fixed charge per trip, and per unit per cell.
type transportMode struct {
	load    int
	perTrip float64
	perUnit float64
}

var transportModes = map[string]transportMode{
	"cart":  {load: 20, perTrip: 2, perUnit: 0.05},
	"barge": {load: 150, perTrip: 10, perUnit: 0.012},
	"ship":  {load: 400, perTrip: 24, perUnit: 0.008},
	"air":   {load: 40, perTrip: 30, perUnit: 0.2},
}

// vesselOf is the craft a quay takes, by the length its berth was planned for (town/src/landplan.ts): a sampan
// at a landing (1.6 cells), a barge at a river wharf (3.8), a coaster (5.2) or a freighter (7) at the sea's.
func vesselOf(length float64) (string, transportMode) {
	switch {
	case length <= 0:
		return "", transportMode{}
	case length <= 2.5:
		return "sampan", transportMode{load: 12, perTrip: 3, perUnit: 0.03}
	case length <= 4.5:
		return "barge", transportModes["barge"]
	case length <= 6:
		return "coaster", transportMode{load: 250, perTrip: 16, perUnit: 0.01}
	}
	return "freighter", transportModes["ship"]
}

// craftBetween is the craft a way by water takes between two quays: the smaller quay's, so a landing's sampan
// carries a landing's loads whatever the port at the other end.
func craftBetween(a, b *LandWaterTerminal, mode string) (string, transportMode) {
	length := math.Min(a.Vessel, b.Vessel)
	if length <= 0 {
		length = math.Max(a.Vessel, b.Vessel)
	}
	if name, m := vesselOf(length); name != "" {
		return name, m
	}
	if mode == "ship" {
		return "freighter", transportModes["ship"]
	}
	return "barge", transportModes["barge"]
}

// handling is the hours to load (or unload) at a terminal: quicker at a port than at a hand-worked landing.
func handling(kind string) float64 {
	switch kind {
	case "port":
		return 1
	case "wharf":
		return 1.5
	case "jetty":
		return 2
	case "airfield":
		return 0.5
	case "airstrip":
		return 0.7
	}
	return 0
}

// freightOf is what a shipment costs by a way, how much a trip carries, and how many trips it takes.
func freightOf(mode string, amount int, distance float64, airLoad int) (int, int, int) {
	m := transportModes[mode]
	if mode == "air" && airLoad > 0 {
		m.load = airLoad
	}
	return freightBy(m, amount, distance)
}

func freightBy(m transportMode, amount int, distance float64) (int, int, int) {
	if amount < 1 {
		amount = 1
	}
	trips := (amount + m.load - 1) / m.load
	return int(math.Ceil(float64(trips)*m.perTrip + float64(amount)*distance*m.perUnit)), m.load, trips
}

// waterAt says whether a cell is water a vessel uses: the sea for a ship; a river or lake for a barge (a barge
// also runs the coast between river mouths, so the sea is open to it too).
func (p AtlasProfile) waterAt(c AtlasCell, rivers map[AtlasCell]bool, sea bool) bool {
	t := p.Terrain[atlasIndex(c)]
	if sea {
		return t == "sea"
	}
	return t == "sea" || t == "lake" || rivers[c]
}

// waterReach is the water nearest a town's cell, within the reach of its quay (six cells), or false.
func (p AtlasProfile) waterReach(c AtlasCell, rivers map[AtlasCell]bool, sea bool) (AtlasCell, bool) {
	best, bestD := AtlasCell{}, math.Inf(1)
	for dy := -6; dy <= 6; dy++ {
		for dx := -6; dx <= 6; dx++ {
			n := AtlasCell{c[0] + dx, c[1] + dy}
			if !atlasInside(n) || !p.waterAt(n, rivers, sea) {
				continue
			}
			if d := math.Hypot(float64(dx), float64(dy)); d < bestD || (d == bestD && atlasIndex(n) < atlasIndex(best)) {
				best, bestD = n, d
			}
		}
	}
	return best, !math.IsInf(bestD, 1)
}

// waterRoute is the way by water between two towns' quays, and its hours under the weather (ok false when none
// is open). A ship goes at 0.18 h a cell at sea; a barge 0.35 on a river, 0.28 on a lake, 0.22 along the coast.
func (p AtlasProfile) waterRoute(from, to AtlasCell, sea bool, weather string) (AtlasPath, float64, bool) {
	rivers := map[AtlasCell]bool{}
	for _, path := range p.Rivers {
		for _, c := range path {
			rivers[c] = true
		}
	}
	a, okA := p.waterReach(from, rivers, sea)
	b, okB := p.waterReach(to, rivers, sea)
	if !okA || !okB {
		return nil, 0, false
	}
	closedSea := weather == "gale" || weather == "typhoon"
	closedRiver := weather == "downpour" || weather == "typhoon"
	slow := map[string]float64{"clear": 1, "rain": 1.1, "downpour": 1.4, "snow": 1.2, "frost": 1.3, "gale": 1.5, "typhoon": 2}[weather]
	if slow == 0 {
		slow = 1
	}
	cost := func(c AtlasCell) float64 {
		t := p.Terrain[atlasIndex(c)]
		switch {
		case t == "sea":
			if closedSea {
				return math.Inf(1)
			}
			if sea {
				return 0.18 * slow
			}
			return 0.22 * slow
		case t == "lake":
			if closedRiver {
				return math.Inf(1)
			}
			return 0.28 * slow
		case rivers[c]:
			if closedRiver {
				return math.Inf(1)
			}
			return 0.35 * slow
		}
		return math.Inf(1)
	}
	if !p.waterAt(a, rivers, sea) || !p.waterAt(b, rivers, sea) || math.IsInf(cost(a), 1) || math.IsInf(cost(b), 1) {
		return nil, 0, false
	}
	dist, back := make([]float64, len(p.Terrain)), make([]int, len(p.Terrain))
	for i := range dist {
		dist[i], back[i] = math.Inf(1), -1
	}
	start, end := atlasIndex(a), atlasIndex(b)
	dist[start] = 0
	q := &atlasQueue{{start, 0}}
	heap.Init(q)
	for q.Len() > 0 {
		item := q.take()
		if item.cost > dist[item.cell] {
			continue
		}
		if item.cell == end {
			break
		}
		c := atlasCell(item.cell)
		for _, d := range atlasSteps {
			n := AtlasCell{c[0] + d[0], c[1] + d[1]}
			if !atlasInside(n) || !p.waterAt(n, rivers, sea) {
				continue
			}
			length := 1.
			if d[0] != 0 && d[1] != 0 {
				length = math.Sqrt2
			}
			next := item.cost + (cost(c)+cost(n))*.5*length
			if i := atlasIndex(n); next < dist[i] {
				dist[i], back[i] = next, item.cell
				heap.Push(q, atlasQueueItem{i, next})
			}
		}
	}
	if math.IsInf(dist[end], 1) {
		return nil, 0, false
	}
	path := AtlasPath{}
	for at := end; at >= 0; at = back[at] {
		path = append(path, atlasCell(at))
		if at == start {
			break
		}
	}
	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}
	// The way from each town to its water, and back, is the quay's own (its approach) and is counted in handling.
	return path, dist[end], true
}

func pathLength(path AtlasPath) float64 {
	d := 0.
	for i := 1; i < len(path); i++ {
		d += math.Hypot(float64(path[i][0]-path[i-1][0]), float64(path[i][1]-path[i-1][1]))
	}
	return math.Round(d*100) / 100
}

// journeyOptions are the ways a shipment of `amount` can go between two towns now, each with its time and
// freight; closed or impossible ways are left out. The road is always tried.
func (p AtlasProfile) journeyOptions(from, to AtlasCell, a, b TownTerminals, amount int, weather string) ([]AtlasRoute, error) {
	options := []AtlasRoute{}
	road, err := p.route(from, to, weather)
	if err != nil {
		return nil, err
	}
	if road.Hours != nil {
		freight, load, trips := freightOf("cart", amount, road.Distance, 0)
		road.Model, road.Mode, road.Freight, road.Load, road.Trips = atlasNetworkModel, "cart", freight, load, trips
		road.Legs = []AtlasLeg{{Mode: "cart", Cells: road.Cells, Hours: *road.Hours}}
		options = append(options, road)
	}
	hand := func(t *LandWaterTerminal) float64 {
		if t.Outer {
			return 0.4
		}
		return 0.2
	}
	if a.Water != nil && b.Water != nil {
		sea := a.Water.On == "sea" && b.Water.On == "sea"
		if path, hours, ok := p.waterRoute(from, to, sea, weather); ok {
			mode := "barge"
			if sea {
				mode = "ship"
			}
			ends := handling(a.Water.Kind) + handling(b.Water.Kind) + hand(a.Water) + hand(b.Water)
			total := math.Ceil((hours+ends)*60) / 60
			distance := pathLength(path)
			vessel, craft := craftBetween(a.Water, b.Water, mode)
			freight, load, trips := freightBy(craft, amount, distance)
			options = append(options, AtlasRoute{
				Cells: path, Hours: &total, Distance: distance, Weather: weather, Model: atlasNetworkModel, Mode: mode,
				Freight: freight, Load: load, Trips: trips, Vessel: vessel,
				Legs: []AtlasLeg{{Mode: "cart", Hours: hand(a.Water) + handling(a.Water.Kind)}, {Mode: mode, Cells: path, Hours: math.Round(hours*100) / 100}, {Mode: "cart", Hours: hand(b.Water) + handling(b.Water.Kind)}},
			})
		}
	}
	if a.Air != nil && b.Air != nil && weather != "downpour" && weather != "snow" && weather != "gale" && weather != "typhoon" {
		distance := math.Round(math.Hypot(float64(to[0]-from[0]), float64(to[1]-from[1]))*100) / 100
		flight := distance * 0.035
		if weather == "rain" {
			flight *= 1.2
		}
		ends := handling(a.Air.Kind) + handling(b.Air.Kind) + 0.4
		total := math.Ceil((flight+ends)*60) / 60
		// A light aircraft at an airstrip carries a tenth of a freighter's load: the same biplane flies the whole
		// way, to an airfield as from one; two airfields send the twin-engined freighter.
		airLoad, airframe := transportModes["air"].load, "twin"
		if a.Air.Kind == "airstrip" || b.Air.Kind == "airstrip" {
			airLoad, airframe = 8, "biplane"
		}
		freight, load, trips := freightOf("air", amount, distance, airLoad)
		options = append(options, AtlasRoute{
			Cells: AtlasPath{from, to}, Hours: &total, Distance: distance, Weather: weather, Model: atlasNetworkModel, Mode: "air",
			Freight: freight, Load: load, Trips: trips, Vessel: airframe,
			Legs: []AtlasLeg{{Mode: "cart", Hours: 0.2 + handling(a.Air.Kind)}, {Mode: "air", Cells: AtlasPath{from, to}, Hours: math.Round(flight*100) / 100}, {Mode: "cart", Hours: 0.2 + handling(b.Air.Kind)}},
		})
	}
	for i := range options {
		options[i].Amount = amount
	}
	sort.SliceStable(options, func(i, j int) bool { return *options[i].Hours < *options[j].Hours })
	return options, nil
}

// chooseJourney picks a way: "auto" takes the cheapest that arrives within a day (the quickest if none does);
// a named way is taken if it is open, else auto.
func chooseJourney(options []AtlasRoute, prefer string) (AtlasRoute, bool) {
	if len(options) == 0 {
		return AtlasRoute{}, false
	}
	for _, o := range options {
		if o.Mode == prefer {
			return o, true
		}
	}
	best := -1
	for i, o := range options {
		if *o.Hours > 24 {
			continue
		}
		if best < 0 || o.Freight < options[best].Freight || (o.Freight == options[best].Freight && *o.Hours < *options[best].Hours) {
			best = i
		}
	}
	if best < 0 {
		best = 0
	}
	return options[best], true
}

// debitSavedCoins takes freight from a town's treasury in its save (as much as it holds) and from its summary's
// coins, and says how much was taken.
func debitSavedCoins(saveGz, summaryJSON []byte, coins int) ([]byte, []byte, int, error) {
	if coins <= 0 {
		return saveGz, summaryJSON, 0, nil
	}
	z, err := gzip.NewReader(bytes.NewReader(saveGz))
	if err != nil {
		return nil, nil, 0, fmt.Errorf("town freight save: %w", err)
	}
	defer func() { _ = z.Close() }()
	raw, err := io.ReadAll(io.LimitReader(z, maxEngineOutput+1))
	if err != nil || len(raw) > maxEngineOutput {
		return nil, nil, 0, errors.New("town freight save is invalid or too large")
	}
	var file, world, resources map[string]json.RawMessage
	if err := json.Unmarshal(raw, &file); err != nil {
		return nil, nil, 0, err
	}
	if err := checkWriterHeader(file["agCompatibility"]); err != nil {
		return nil, nil, 0, err
	}
	if err := json.Unmarshal(file["world"], &world); err != nil {
		return nil, nil, 0, err
	}
	if err := json.Unmarshal(world["resources"], &resources); err != nil {
		return nil, nil, 0, err
	}
	var treasury map[string]json.RawMessage
	if err := json.Unmarshal(resources["Town/Treasury"], &treasury); err != nil {
		return nil, nil, 0, errors.New("town freight save has no treasury")
	}
	var held float64
	if err := json.Unmarshal(treasury["coins"], &held); err != nil {
		return nil, nil, 0, errors.New("town freight save has no coins")
	}
	taken := int(math.Min(float64(coins), math.Max(0, math.Floor(held))))
	if taken == 0 {
		return saveGz, summaryJSON, 0, nil
	}
	if treasury["coins"], err = json.Marshal(int64(math.Round(held)) - int64(taken)); err != nil {
		return nil, nil, 0, err
	}
	if resources["Town/Treasury"], err = json.Marshal(treasury); err != nil {
		return nil, nil, 0, err
	}
	if world["resources"], err = json.Marshal(resources); err != nil {
		return nil, nil, 0, err
	}
	if file["world"], err = json.Marshal(world); err != nil {
		return nil, nil, 0, err
	}
	out, err := json.Marshal(file)
	if err != nil {
		return nil, nil, 0, err
	}
	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	if _, err := zw.Write(out); err != nil {
		return nil, nil, 0, err
	}
	if err := zw.Close(); err != nil {
		return nil, nil, 0, err
	}
	summary := summaryJSON
	var s map[string]json.RawMessage
	if json.Unmarshal(summaryJSON, &s) == nil {
		var have float64
		if json.Unmarshal(s["coins"], &have) == nil {
			if s["coins"], err = json.Marshal(int64(math.Round(have)) - int64(taken)); err == nil {
				if next, err := json.Marshal(s); err == nil {
					summary = next
				}
			}
		}
	}
	return buf.Bytes(), summary, taken, nil
}
