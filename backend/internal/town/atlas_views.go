package town

import (
	"context"
	"errors"
	"sort"
)

type AtlasTownView struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Tier      int       `json:"tier"`
	At        AtlasCell `json:"at"`
	County    string    `json:"county"`
	Mine      bool      `json:"mine,omitempty"`
	Condition string    `json:"condition"`
	// Leaning and Events: its place in the campaign and today's events (ag-town-21 on, ideology.go).
	Leaning *LeaningView `json:"leaning,omitempty"`
	Events  []string     `json:"events,omitempty"`
}

// AtlasConflictView is a pair of linked towns the campaign set against each other: broken off (断交), or hostile (武斗).
type AtlasConflictView struct {
	A        string       `json:"a"`
	B        string       `json:"b"`
	Relation RelationView `json:"relation"`
	Severed  bool         `json:"severed,omitempty"`
	Hostile  bool         `json:"hostile,omitempty"`
}
type AtlasDepositView struct {
	ID        string         `json:"id"`
	Kind      string         `json:"kind"`
	Knowledge string         `json:"knowledge"`
	At        *AtlasCell     `json:"at,omitempty"`
	Area      *AtlasAreaView `json:"area,omitempty"`
	Band      any            `json:"band"`
	Renews    *bool          `json:"renews,omitempty"`
}
type AtlasAreaView struct {
	At     AtlasCell `json:"at"`
	Radius int       `json:"radius"`
}
type AtlasGeneratorView struct {
	ID      string `json:"id"`
	Version int    `json:"version"`
}

// Construct this response explicitly. AtlasProfile and AtlasReserve are private storage types.
type AtlasView struct {
	Provenance string             `json:"provenance"`
	Generator  AtlasGeneratorView `json:"generator"`
	Size       int                `json:"size"`
	Unit       string             `json:"unit"`
	Terrain    []string           `json:"terrain"`
	Elevation  []float64          `json:"elevation"`
	Rivers     []AtlasPath        `json:"rivers"`
	Roads      []AtlasPath        `json:"roads"`
	Counties   []AtlasCounty      `json:"counties"`
	Towns      []AtlasTownView    `json:"towns"`
	Deposits   []AtlasDepositView `json:"deposits"`
	// Journeys are the customer's own shipments on the map, by way (水陆空): absent for an admin's view.
	Journeys []AtlasJourneyView `json:"journeys,omitempty"`
	// Conflicts are the linked pairs the campaign set against each other (ag-town-21 on).
	Conflicts []AtlasConflictView `json:"conflicts,omitempty"`
}
type TownAtlasView struct {
	Enabled bool       `json:"enabled"`
	Ready   bool       `json:"ready"`
	Atlas   *AtlasView `json:"atlas,omitempty"`
	Weather string     `json:"weather"`
	Day     int64      `json:"day"`
}

var atlasBands = []string{"trace", "small", "medium", "large", "rich"}

func atlasKnowledgeView(d AtlasReserve, k atlasKnown) AtlasDepositView {
	v := AtlasDepositView{ID: d.ID, Kind: d.Kind, Knowledge: k.Knowledge}
	if k.Knowledge == "surveyed" {
		at := d.At
		v.At = &at
		v.Band = atlasBands[d.Band-1]
		renews := d.Renews
		v.Renews = &renews
	} else {
		v.Area = &AtlasAreaView{At: k.At, Radius: k.Radius}
		v.Band = [2]string{atlasBands[k.Low-1], atlasBands[k.High-1]}
	}
	return v
}

func (s *Service) atlasWeather(t *RegionTown) string {
	if t == nil {
		return "clear"
	}
	area := s.ladder.AreaOf(t.X.Int64, t.Y.Int64)
	w := s.ladder.WeatherOn(s.today(), area[0], area[1])
	if w.Typhoon {
		return "typhoon"
	}
	switch w.Sky {
	case "rain":
		return "rain"
	case "downpour":
		return "downpour"
	case "snow":
		return "snow"
	case "frost":
		return "frost"
	case "gale":
		return "gale"
	default:
		return "clear"
	}
}

func (s *Service) WorldAtlas(ctx context.Context, userID int64, admin bool) (TownAtlasView, error) {
	v := TownAtlasView{Enabled: s.Enabled() && s.cfg.WorldEnabled, Weather: "clear", Day: s.today()}
	if !v.Enabled {
		return v, nil
	}
	p, err := s.currentAtlas(ctx)
	if err != nil || p == nil {
		return v, err
	}
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return v, err
	}
	a := &AtlasView{Provenance: "live", Generator: AtlasGeneratorView{p.Generator, p.Version}, Size: p.Size, Unit: "cell", Terrain: p.Terrain, Elevation: p.Elevation, Rivers: p.Rivers, Roads: p.Roads, Counties: p.Counties, Towns: []AtlasTownView{}, Deposits: []AtlasDepositView{}}
	// A world without rivers or roads still sends its layers, empty (never null).
	if a.Rivers == nil {
		a.Rivers = []AtlasPath{}
	}
	if a.Roads == nil {
		a.Roads = []AtlasPath{}
	}
	if a.Counties == nil {
		a.Counties = []AtlasCounty{}
	}
	var me *RegionTown
	for _, t := range towns {
		at, ok := atlasTownCell(t)
		if !ok {
			continue
		}
		mine := !admin && t.UserID == userID
		a.Towns = append(a.Towns, AtlasTownView{ID: t.PublicID, Name: t.Name, Tier: t.Tier, At: at, County: "legacy", Mine: mine, Condition: t.Condition, Leaning: leaningView(t.Summary), Events: eventsOf(t.Summary)})
		if mine {
			copy := t
			me = &copy
		}
	}
	if !admin && me == nil {
		return v, nil
	}
	// The pairs the campaign set against each other, among the towns linked on the map.
	if conflicts, err := s.atlasConflicts(ctx, towns); err != nil {
		return v, err
	} else {
		a.Conflicts = conflicts
	}
	v.Weather = s.atlasWeather(me)
	if !admin {
		if journeys, err := s.store.AtlasJourneys(ctx, userID, s.now()); err == nil {
			a.Journeys = journeys
		}
	}
	if admin {
		for _, d := range p.Deposits {
			a.Deposits = append(a.Deposits, atlasKnowledgeView(d, atlasKnown{Knowledge: "surveyed"}))
		}
	} else {
		known := map[string]atlasKnown{}
		rows, err := s.store.read().QueryContext(ctx, `SELECT deposit_id,knowledge,area_x,area_y,radius,band_low,band_high FROM town_atlas_knowledge WHERE user_id=$1 AND world_id=1 ORDER BY deposit_id`, userID)
		if err != nil {
			return v, err
		}
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var k atlasKnown
			if err := rows.Scan(&k.Deposit, &k.Knowledge, &k.At[0], &k.At[1], &k.Radius, &k.Low, &k.High); err != nil {
				return v, err
			}
			if k.Low < 1 || k.High > 5 || k.Low > k.High || !atlasInside(k.At) ||
				(k.Knowledge != "surveyed" && k.Knowledge != "traded") ||
				(k.Knowledge == "surveyed" && (k.Radius != 0 || k.Low != k.High)) ||
				(k.Knowledge == "traded" && (k.Radius < 4 || k.Radius > 8 || k.Low == k.High)) {
				return v, errors.New("atlas: invalid stored knowledge")
			}
			known[k.Deposit] = k
		}
		if err := rows.Err(); err != nil {
			return v, err
		}
		for _, d := range p.Deposits {
			if k, ok := known[d.ID]; ok {
				a.Deposits = append(a.Deposits, atlasKnowledgeView(d, k))
			}
		}
	}
	v.Ready, v.Atlas = true, a
	return v, nil
}

func (s *Service) WorldRoute(ctx context.Context, userID int64, to string) (AtlasRoute, error) {
	if !s.Enabled() || !s.cfg.WorldEnabled {
		return AtlasRoute{}, refuse("notFounded")
	}
	p, err := s.currentAtlas(ctx)
	if err != nil {
		return AtlasRoute{}, err
	}
	if p == nil {
		return AtlasRoute{}, refuse("worldPreparing")
	}
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return AtlasRoute{}, err
	}
	var from, peer *RegionTown
	for i := range towns {
		t := &towns[i]
		if _, ok := atlasTownCell(*t); !ok {
			continue
		}
		if t.UserID == userID {
			from = t
		}
		if t.PublicID == to {
			peer = t
		}
	}
	if from == nil || peer == nil {
		return AtlasRoute{}, refuse("notFounded")
	}
	f, _ := atlasTownCell(*from)
	t, _ := atlasTownCell(*peer)
	// Every way the two towns' land allows now (水陆空, atlas_network.go), for a typical shipment: the way a
	// shipment would take is the route; the rest are listed with their times and freight.
	options, err := p.journeyOptions(f, t, terminalsFrom(from.Summary), terminalsFrom(peer.Summary), routeInspectionAmount, s.atlasWeather(from))
	if err != nil {
		return AtlasRoute{}, err
	}
	route, ok := chooseJourney(options, "auto")
	if !ok {
		// No way open: the road's own answer (no hours), in the network's model.
		if route, err = p.route(f, t, s.atlasWeather(from)); err != nil {
			return AtlasRoute{}, err
		}
		route.Model, route.Mode, route.Amount = atlasNetworkModel, "cart", routeInspectionAmount
	}
	for _, o := range options {
		route.Ways = append(route.Ways, AtlasWay{Mode: o.Mode, Vessel: o.Vessel, Hours: *o.Hours, Freight: o.Freight, Load: o.Load, Trips: o.Trips})
	}
	route.From, route.To = from.PublicID, peer.PublicID
	return route, nil
}

// routeInspectionAmount is the shipment a route inspection prices: a typical gift of goods.
const routeInspectionAmount = 10

// atlasConflicts are the linked pairs broken off (断交) or hostile (武斗) over the campaign, by public id.
func (s *Service) atlasConflicts(ctx context.Context, towns []RegionTown) ([]AtlasConflictView, error) {
	placed := make([]RegionTown, 0, len(towns))
	for _, t := range towns {
		if t.Founded && t.X.Valid && t.Y.Valid {
			placed = append(placed, t)
		}
	}
	relations, err := s.store.Relations(ctx)
	if err != nil {
		return nil, err
	}
	now := s.now()
	byID := map[int64]RegionTown{}
	for _, t := range placed {
		byID[t.UserID] = t
	}
	seen := map[[2]int64]bool{}
	out := []AtlasConflictView{}
	for id, ns := range neighboursOf(placed) {
		for _, n := range ns {
			lo, hi := pairOf(id, n.UserID)
			if seen[[2]int64{lo, hi}] {
				continue
			}
			seen[[2]int64{lo, hi}] = true
			a, b := byID[lo], byID[hi]
			rel := drifted(relations[[2]int64{lo, hi}], now)
			cut, war := severed(rel.Score, a.Summary, b.Summary), hostile(rel.Score, a.Summary, b.Summary)
			if cut || war {
				out = append(out, AtlasConflictView{A: a.PublicID, B: b.PublicID, Relation: relationView(rel), Severed: cut, Hostile: war})
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].A+out[i].B < out[j].A+out[j].B })
	return out, nil
}
