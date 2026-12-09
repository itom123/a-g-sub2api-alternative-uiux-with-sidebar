package town

// Original, server-owned game geography. These are game cells and hours, not a geographical
// survey or transport-engineering model. A generated world is persisted once, never rerolled.
import (
	"container/heap"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"sort"
)

const atlasSize = 144
const atlasCountySize = 48
const atlasOrigin = 48
const atlasGenerator = "ag-world-1"
const atlasTravelModel = "ag-cart-1"

type AtlasCell [2]int
type AtlasPath []AtlasCell
type AtlasCounty struct {
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Origin AtlasCell `json:"origin"`
	Size   int       `json:"size"`
	Legacy bool      `json:"legacy"`
}

// AtlasReserve is private storage. Do not embed it in an HTTP response; customer knowledge is a
// separate projection. The opaque ID does not encode a coordinate or sequence number.
type AtlasReserve struct {
	ID       string    `json:"id"`
	Kind     string    `json:"kind"`
	At       AtlasCell `json:"at"`
	Quantity int       `json:"quantity"`
	Band     int       `json:"band"`
	Renews   bool      `json:"renews"`
}

type AtlasProfile struct {
	Version   int            `json:"version"`
	Generator string         `json:"generator"`
	Size      int            `json:"size"`
	Terrain   []string       `json:"terrain"`
	Elevation []float64      `json:"elevation"`
	Rivers    []AtlasPath    `json:"rivers"`
	Roads     []AtlasPath    `json:"roads"`
	Counties  []AtlasCounty  `json:"counties"`
	Deposits  []AtlasReserve `json:"deposits"`
	Protected []AtlasCell    `json:"protected"`
}

var atlasTerrainCosts = map[string]float64{
	"plain": .15, "farmland": .15, "forest": .25, "hills": .35, "desert": .45,
	"marsh": .7, "mountain": 1, "sea": math.Inf(1), "lake": math.Inf(1), "rock": math.Inf(1),
}
var atlasResourceKinds = map[string]bool{"grain": true, "timber": true, "stone": true, "clay": true, "iron": true, "coal": true, "salt": true, "fish": true}
var atlasSteps = []AtlasCell{{1, 0}, {0, 1}, {-1, 0}, {0, -1}, {1, 1}, {-1, 1}, {-1, -1}, {1, -1}}

func atlasInside(c AtlasCell) bool {
	return c[0] >= 0 && c[1] >= 0 && c[0] < atlasSize && c[1] < atlasSize
}
func atlasIndex(c AtlasCell) int           { return c[1]*atlasSize + c[0] }
func atlasCell(i int) AtlasCell            { return AtlasCell{i % atlasSize, i / atlasSize} }
func atlasClamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

func atlasHash(seed []byte, channel string, x, y int) [32]byte {
	h := hmac.New(sha256.New, seed)
	_, _ = fmt.Fprintf(h, "%s:%d:%d", channel, x, y)
	var out [32]byte
	copy(out[:], h.Sum(nil))
	return out
}

// Coherent terrain has its own numeric channel. Deposits use a separate HMAC channel below.
func atlasNoise(seed uint64, x, y int) float64 {
	n := seed ^ uint64(int64(x)+4096)*0x9e3779b97f4a7c15 ^ uint64(int64(y)+4096)*0xbf58476d1ce4e5b9
	n = (n ^ (n >> 30)) * 0xbf58476d1ce4e5b9
	n = (n ^ (n >> 27)) * 0x94d049bb133111eb
	n ^= n >> 31
	return float64(n>>11) / 9007199254740992
}
func atlasField(seed uint64, x, y float64) float64 {
	ix, iy := int(math.Floor(x)), int(math.Floor(y))
	fx, fy := x-float64(ix), y-float64(iy)
	fx = fx * fx * (3 - 2*fx)
	fy = fy * fy * (3 - 2*fy)
	a := atlasNoise(seed, ix, iy)*(1-fx) + atlasNoise(seed, ix+1, iy)*fx
	b := atlasNoise(seed, ix, iy+1)*(1-fx) + atlasNoise(seed, ix+1, iy+1)*fx
	return a*(1-fy) + b*fy
}
func atlasFBM(seed uint64, x, y float64) float64 {
	sum, weight, total := 0., 1., 0.
	for octave := 0; octave < 5; octave++ {
		sum += atlasField(seed+uint64(octave)*7919, x, y) * weight
		total += weight
		weight *= .5
		x *= 2
		y *= 2
	}
	return sum / total
}

func generateAtlas(seed []byte, legacy []AtlasCell) (AtlasProfile, error) {
	if len(seed) < 16 {
		return AtlasProfile{}, errors.New("atlas: seed must have at least 128 bits")
	}
	p := AtlasProfile{Version: 1, Generator: atlasGenerator, Size: atlasSize, Terrain: make([]string, atlasSize*atlasSize), Elevation: make([]float64, atlasSize*atlasSize), Rivers: []AtlasPath{}, Roads: []AtlasPath{}, Counties: []AtlasCounty{}, Deposits: []AtlasReserve{}, Protected: []AtlasCell{}}
	key := atlasHash(seed, "terrain", 0, 0)
	n := binary.BigEndian.Uint64(key[:8])
	for i := range p.Terrain {
		c := atlasCell(i)
		x, y := float64(c[0]), float64(c[1])
		dx, dy := (x-72)/72, (y-72)/72
		rim := math.Max(0, 1-math.Hypot(dx*.95, dy*1.05))
		ridge := math.Max(0, 1-math.Abs(x-35)/25) * .3
		e := atlasClamp(.55*atlasFBM(n, x/32, y/32)+.65*rim+ridge-.12, 0, .99)
		m := .65*atlasFBM(n^0x6512cb31, x/28, y/28) + .35*x/atlasSize
		p.Elevation[i] = math.Round(e*1e6) / 1e6
		switch {
		case e < .3:
			p.Terrain[i] = "sea"
		case e > .85:
			p.Terrain[i] = "rock"
		case e > .72:
			p.Terrain[i] = "mountain"
		case e > .6:
			p.Terrain[i] = "hills"
		case e < .35 && m > .6:
			p.Terrain[i] = "marsh"
		case m < .33:
			p.Terrain[i] = "desert"
		case m > .6:
			p.Terrain[i] = "forest"
		default:
			p.Terrain[i] = "plain"
		}
	}
	// The original county remains habitable for existing and future first-free-cell placements.
	// It can be wooded/hilly, but new sea, bare rock and mountains are never put under old towns.
	for y := atlasOrigin; y < atlasOrigin+atlasCountySize; y++ {
		for x := atlasOrigin; x < atlasOrigin+atlasCountySize; x++ {
			i := atlasIndex(AtlasCell{x, y})
			if math.IsInf(atlasTerrainCosts[p.Terrain[i]], 1) || p.Terrain[i] == "mountain" || p.Terrain[i] == "marsh" {
				p.Terrain[i] = "plain"
			}
		}
	}
	protected := map[AtlasCell]bool{}
	for _, c := range legacy {
		if c[0] < 0 || c[1] < 0 || c[0] >= atlasCountySize || c[1] >= atlasCountySize {
			return AtlasProfile{}, errors.New("atlas: invalid legacy county cell")
		}
		c = AtlasCell{c[0] + atlasOrigin, c[1] + atlasOrigin}
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				a := AtlasCell{c[0] + dx, c[1] + dy}
				if atlasInside(a) {
					protected[a] = true
				}
			}
		}
	}
	for c := range protected {
		p.Protected = append(p.Protected, c)
		p.Terrain[atlasIndex(c)] = "plain"
	}
	sort.Slice(p.Protected, func(i, j int) bool { return atlasIndex(p.Protected[i]) < atlasIndex(p.Protected[j]) })
	// Sorted compatibility access paths connect every existing footprint to a common county spine.
	// These are baseline access, not usage-earned projects or a relocation of an island's roads.
	road := func(from, to AtlasCell) {
		path := AtlasPath{from}
		c := from
		for c[0] != to[0] {
			if c[0] < to[0] {
				c[0]++
			} else {
				c[0]--
			}
			path = append(path, c)
		}
		for c[1] != to[1] {
			if c[1] < to[1] {
				c[1]++
			} else {
				c[1]--
			}
			path = append(path, c)
		}
		p.Roads = append(p.Roads, path)
		for _, a := range path {
			p.Terrain[atlasIndex(a)] = "plain"
		}
	}
	hub := AtlasCell{72, 72}
	road(AtlasCell{48, 72}, AtlasCell{95, 72})
	centres := map[AtlasCell]bool{}
	for _, c := range legacy {
		centres[AtlasCell{c[0] + atlasOrigin, c[1] + atlasOrigin}] = true
	}
	ordered := []AtlasCell{}
	for c := range centres {
		ordered = append(ordered, c)
	}
	sort.Slice(ordered, func(i, j int) bool { return atlasIndex(ordered[i]) < atlasIndex(ordered[j]) })
	for _, c := range ordered {
		road(c, hub)
	}
	// Drain depressions once, retaining lake surfaces and strict downstream parents.
	p.traceRivers(protected)
	riverCells := map[AtlasCell]bool{}
	for _, path := range p.Rivers {
		for _, c := range path {
			riverCells[c] = true
		}
	}
	for i, t := range p.Terrain {
		if t != "plain" || protected[atlasCell(i)] {
			continue
		}
		c := atlasCell(i)
		for _, d := range atlasSteps {
			if riverCells[AtlasCell{c[0] + d[0], c[1] + d[1]}] {
				p.Terrain[i] = "farmland"
				break
			}
		}
	}
	names := []string{"西北县", "北县", "东北县", "西县", "本县", "东县", "西南县", "南县", "东南县"}
	for y := 0; y < 3; y++ {
		for x := 0; x < 3; x++ {
			id := fmt.Sprintf("county-%d-%d", x, y)
			if x == 1 && y == 1 {
				id = "legacy"
			}
			p.Counties = append(p.Counties, AtlasCounty{id, names[y*3+x], AtlasCell{x * 48, y * 48}, 48, x == 1 && y == 1})
		}
	}
	kinds := []string{"grain", "timber", "stone", "clay", "iron", "coal", "salt", "fish"}
	for i, t := range p.Terrain {
		c := atlasCell(i)
		if protected[c] {
			continue
		}
		for _, kind := range kinds {
			odds := 0.
			switch kind {
			case "grain":
				if t == "farmland" {
					odds = .06
				}
			case "timber":
				if t == "forest" {
					odds = .025
				}
			case "stone":
				if t == "rock" || t == "hills" {
					odds = .018
				}
			case "clay":
				if t == "farmland" {
					odds = .025
				}
			case "iron":
				if t == "mountain" || t == "rock" {
					odds = .025
				}
			case "coal":
				if t == "hills" || t == "mountain" {
					odds = .02
				}
			case "salt":
				if t == "desert" {
					odds = .02
				}
			case "fish":
				if t == "sea" || t == "lake" {
					for _, d := range atlasSteps {
						a := AtlasCell{c[0] + d[0], c[1] + d[1]}
						if atlasInside(a) && !math.IsInf(atlasTerrainCosts[p.Terrain[atlasIndex(a)]], 1) {
							odds = .035
							break
						}
					}
				}
			}
			if odds == 0 {
				continue
			}
			h := atlasHash(seed, "reserve-"+kind, c[0], c[1])
			if float64(binary.BigEndian.Uint32(h[:4]))/4294967296 >= odds {
				continue
			}
			band := int(h[4]%5) + 1
			quantity := band*1000 + int(binary.BigEndian.Uint16(h[5:7]))%1000
			p.Deposits = append(p.Deposits, AtlasReserve{hex.EncodeToString(h[8:24]), kind, c, quantity, band, kind == "grain" || kind == "timber" || kind == "fish"})
		}
	}
	return p, p.validate()
}

// Priority flooding gives every unprotected cell one downstream parent, even across a basin.
// Elevation records the filled surface for cartography; water retained above ground is a lake.
// A protected old settlement is a hole in this drainage graph, never an invented river crossing.
func (p *AtlasProfile) traceRivers(protected map[AtlasCell]bool) {
	ground := append([]float64(nil), p.Elevation...)
	visited, parent, area := make([]bool, len(ground)), make([]int, len(ground)), make([]int, len(ground))
	roads := map[AtlasCell]bool{}
	for _, path := range p.Roads {
		for _, c := range path {
			roads[c] = true
		}
	}
	q := &atlasQueue{}
	order := []int{}
	for i := range ground {
		parent[i], area[i] = -1, 1
		c := atlasCell(i)
		if protected[c] {
			visited[i] = true
			continue
		}
		if p.Terrain[i] == "sea" || c[0] == 0 || c[1] == 0 || c[0] == atlasSize-1 || c[1] == atlasSize-1 {
			visited[i] = true
			heap.Push(q, atlasQueueItem{i, ground[i]})
		}
	}
	for q.Len() > 0 {
		item := q.take()
		order = append(order, item.cell)
		c := atlasCell(item.cell)
		for _, d := range atlasSteps {
			a := AtlasCell{c[0] + d[0], c[1] + d[1]}
			if !atlasInside(a) {
				continue
			}
			i := atlasIndex(a)
			if visited[i] {
				continue
			}
			visited[i], parent[i] = true, item.cell
			p.Elevation[i] = math.Max(ground[i], item.cost+1e-9)
			heap.Push(q, atlasQueueItem{i, p.Elevation[i]})
		}
	}
	for i := len(order) - 1; i >= 0; i-- {
		at := order[i]
		if parent[at] >= 0 {
			area[parent[at]] += area[at]
		}
	}
	for i := range ground {
		c := atlasCell(i)
		if protected[c] || roads[c] || p.Terrain[i] == "sea" || (c[0] >= 48 && c[0] < 96 && c[1] >= 48 && c[1] < 96) {
			continue
		}
		if p.Elevation[i]-ground[i] > .025 {
			p.Terrain[i] = "lake"
		}
	}
	sources := []int{}
	for i, t := range p.Terrain {
		if !protected[atlasCell(i)] && t != "sea" && t != "lake" && area[i] >= 16 && p.Elevation[i] > .4 {
			sources = append(sources, i)
		}
	}
	sort.Slice(sources, func(i, j int) bool {
		a, b := sources[i], sources[j]
		if p.Elevation[a] == p.Elevation[b] {
			return a < b
		}
		return p.Elevation[a] > p.Elevation[b]
	})
	p.Rivers = []AtlasPath{}
	chosen := []AtlasCell{}
	for _, start := range sources {
		c := atlasCell(start)
		near := false
		for _, other := range chosen {
			if math.Hypot(float64(c[0]-other[0]), float64(c[1]-other[1])) < 16 {
				near = true
				break
			}
		}
		if near {
			continue
		}
		path := AtlasPath{}
		for at := start; at >= 0 && len(path) < atlasSize*2; at = parent[at] {
			path = append(path, atlasCell(at))
			if p.Terrain[at] == "sea" {
				break
			}
		}
		if len(path) > 4 {
			p.Rivers = append(p.Rivers, path)
			chosen = append(chosen, c)
		}
		if len(chosen) >= 10 {
			break
		}
	}
}

func (p AtlasProfile) validate() error {
	if p.Version != 1 || p.Generator != atlasGenerator || p.Size != atlasSize || len(p.Terrain) != atlasSize*atlasSize || len(p.Elevation) != len(p.Terrain) || len(p.Counties) != 9 || len(p.Deposits) > 10000 {
		return errors.New("atlas: unsupported or invalid saved profile")
	}
	for i, t := range p.Terrain {
		if _, ok := atlasTerrainCosts[t]; !ok || math.IsNaN(p.Elevation[i]) || math.IsInf(p.Elevation[i], 0) || p.Elevation[i] < 0 || p.Elevation[i] > 1 {
			return errors.New("atlas: invalid terrain or elevation")
		}
	}
	for _, c := range p.Protected {
		if !atlasInside(c) || math.IsInf(atlasTerrainCosts[p.Terrain[atlasIndex(c)]], 1) {
			return errors.New("atlas: unsafe protected footprint")
		}
	}
	countyIDs := map[string]bool{}
	for i, county := range p.Counties {
		expected := AtlasCell{(i % 3) * atlasCountySize, (i / 3) * atlasCountySize}
		if county.ID == "" || countyIDs[county.ID] || county.Origin != expected || county.Size != atlasCountySize || county.Legacy != (i == 4) || (i == 4 && county.ID != "legacy") || len(county.Name) > 80 {
			return errors.New("atlas: invalid county geometry")
		}
		countyIDs[county.ID] = true
	}
	for _, paths := range [][]AtlasPath{p.Rivers, p.Roads} {
		for _, path := range paths {
			if len(path) > atlasSize*2 || len(path) == 0 {
				return errors.New("atlas: invalid path length")
			}
			for i, c := range path {
				if !atlasInside(c) {
					return errors.New("atlas: invalid path cell")
				}
				if i > 0 && (math.Abs(float64(c[0]-path[i-1][0])) > 1 || math.Abs(float64(c[1]-path[i-1][1])) > 1 || c == path[i-1]) {
					return errors.New("atlas: disconnected path")
				}
			}
		}
	}
	for _, path := range p.Roads {
		for _, c := range path {
			if math.IsInf(atlasTerrainCosts[p.Terrain[atlasIndex(c)]], 1) {
				return errors.New("atlas: impassable compatibility access")
			}
		}
	}
	for _, path := range p.Rivers {
		for i := 1; i < len(path); i++ {
			if p.Elevation[atlasIndex(path[i])] >= p.Elevation[atlasIndex(path[i-1])] {
				return errors.New("atlas: uphill or cyclic drainage")
			}
		}
	}
	seen := map[string]bool{}
	for _, d := range p.Deposits {
		if len(d.ID) != 32 || seen[d.ID] || !atlasResourceKinds[d.Kind] || !atlasInside(d.At) || d.Quantity <= 0 || d.Band < 1 || d.Band > 5 {
			return errors.New("atlas: invalid private reserve")
		}
		if _, err := hex.DecodeString(d.ID); err != nil {
			return errors.New("atlas: invalid reserve id")
		}
		seen[d.ID] = true
	}
	return nil
}

type AtlasRoute struct {
	From     string    `json:"from"`
	To       string    `json:"to"`
	Cells    AtlasPath `json:"cells"`
	Hours    *float64  `json:"hours"`
	Distance float64   `json:"distance"`
	Weather  string    `json:"weather"`
	Model    string    `json:"model"`
	// From ag-network-1 (atlas_network.go): the way (cart, barge, ship or air), its legs, the freight in the
	// sender's coins, a trip's load and the trips it took, and what the sender's treasury paid.
	Mode    string     `json:"mode,omitempty"`
	Legs    []AtlasLeg `json:"legs,omitempty"`
	Freight int        `json:"freight,omitempty"`
	Load    int        `json:"load,omitempty"`
	Trips   int        `json:"trips,omitempty"`
	Paid    int        `json:"paid,omitempty"`
	// The craft: by water a sampan at a landing, a barge, a coaster or a freighter (the smaller of the two quays'
	// own); by air the biplane (an airstrip at either end) or the twin; the amount the freight was worked out for.
	Vessel string `json:"vessel,omitempty"`
	Amount int    `json:"amount,omitempty"`
	// Every way open now (a route inspection): its time, freight and loads, quickest first.
	Ways []AtlasWay `json:"ways,omitempty"`
}

// AtlasWay is one way a shipment could go now, in brief.
type AtlasWay struct {
	Mode    string  `json:"mode"`
	Vessel  string  `json:"vessel,omitempty"`
	Hours   float64 `json:"hours"`
	Freight int     `json:"freight"`
	Load    int     `json:"load"`
	Trips   int     `json:"trips"`
}

type atlasQueueItem struct {
	cell int
	cost float64
}
type atlasQueue []atlasQueueItem

func (q atlasQueue) Len() int { return len(q) }
func (q atlasQueue) Less(i, j int) bool {
	if q[i].cost == q[j].cost {
		return q[i].cell < q[j].cell
	}
	return q[i].cost < q[j].cost
}
func (q atlasQueue) Swap(i, j int) { q[i], q[j] = q[j], q[i] }
func (q *atlasQueue) Push(v any) {
	item, ok := v.(atlasQueueItem)
	if !ok {
		panic("atlas: invalid internal queue item")
	}
	*q = append(*q, item)
}
func (q *atlasQueue) take() atlasQueueItem {
	item, ok := heap.Pop(q).(atlasQueueItem)
	if !ok {
		panic("atlas: invalid internal queue item")
	}
	return item
}
func (q *atlasQueue) Pop() any { old := *q; v := old[len(old)-1]; *q = old[:len(old)-1]; return v }

func (p AtlasProfile) route(from, to AtlasCell, weather string) (AtlasRoute, error) {
	r := AtlasRoute{Cells: AtlasPath{}, Weather: weather, Model: atlasTravelModel}
	factor, ok := map[string]float64{"clear": 1, "rain": 1.25, "downpour": 1.7, "snow": 1.6, "frost": 1.1, "gale": 1.5, "typhoon": 2}[weather]
	if !ok || !atlasInside(from) || !atlasInside(to) {
		return r, errors.New("atlas: invalid route request")
	}
	if err := p.validate(); err != nil {
		return r, err
	}
	roads, rivers := map[AtlasCell]bool{}, map[AtlasCell]bool{}
	for _, path := range p.Roads {
		for _, c := range path {
			roads[c] = true
		}
	}
	for _, path := range p.Rivers {
		for _, c := range path {
			rivers[c] = true
		}
	}
	cost := func(c AtlasCell) float64 {
		v := atlasTerrainCosts[p.Terrain[atlasIndex(c)]]
		if math.IsInf(v, 1) {
			return v
		}
		if roads[c] {
			v = .1
		}
		if rivers[c] && !roads[c] {
			if weather == "downpour" || weather == "typhoon" {
				return math.Inf(1)
			}
			v += .2
		}
		if weather == "snow" && (p.Terrain[atlasIndex(c)] == "mountain" || p.Terrain[atlasIndex(c)] == "hills") {
			v *= 1.5
		}
		return v * factor
	}
	if math.IsInf(cost(from), 1) || math.IsInf(cost(to), 1) {
		return r, nil
	}
	dist, back := make([]float64, len(p.Terrain)), make([]int, len(p.Terrain))
	for i := range dist {
		dist[i] = math.Inf(1)
		back[i] = -1
	}
	start, end := atlasIndex(from), atlasIndex(to)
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
			a := AtlasCell{c[0] + d[0], c[1] + d[1]}
			if !atlasInside(a) {
				continue
			}
			length := 1.
			if d[0] != 0 && d[1] != 0 {
				if math.IsInf(cost(AtlasCell{c[0] + d[0], c[1]}), 1) || math.IsInf(cost(AtlasCell{c[0], c[1] + d[1]}), 1) {
					continue
				}
				length = math.Sqrt2
			}
			next := item.cost + (cost(c)+cost(a))*.5*length
			i := atlasIndex(a)
			if next < dist[i] {
				dist[i] = next
				back[i] = item.cell
				heap.Push(q, atlasQueueItem{i, next})
			}
		}
	}
	if math.IsInf(dist[end], 1) {
		return r, nil
	}
	hours := math.Ceil(dist[end]*60) / 60
	r.Hours = &hours
	for at := end; at >= 0; at = back[at] {
		r.Cells = append(r.Cells, atlasCell(at))
		if at == start {
			break
		}
	}
	for i, j := 0, len(r.Cells)-1; i < j; i, j = i+1, j-1 {
		r.Cells[i], r.Cells[j] = r.Cells[j], r.Cells[i]
	}
	for i := 1; i < len(r.Cells); i++ {
		r.Distance += math.Hypot(float64(r.Cells[i][0]-r.Cells[i-1][0]), float64(r.Cells[i][1]-r.Cells[i-1][1]))
	}
	r.Distance = math.Round(r.Distance*100) / 100
	return r, nil
}
