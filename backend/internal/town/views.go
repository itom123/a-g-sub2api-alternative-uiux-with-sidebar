package town

import (
	"context"
	"encoding/json"
	"math"
	"sort"
	"time"
)

// TownView is what a customer's town page and dashboard card read.
type TownView struct {
	Enabled    bool    `json:"enabled"`
	Ready      bool    `json:"ready"`
	CatchingUp bool    `json:"catchingUp"`
	ID         string  `json:"id,omitempty"`
	Name       string  `json:"name,omitempty"`
	Tier       *Tier   `json:"tier,omitempty"`
	Next       *Tier   `json:"next,omitempty"`
	Progress   float64 `json:"progress"`
	// Points are the lifetime points (the town's unit, earned by using AG) that grow the town.
	Points float64 `json:"points"`
	// PointsToday are the points earned today so far.
	PointsToday float64         `json:"pointsToday"`
	Condition   string          `json:"condition,omitempty"`
	Provisions  ProvisionsView  `json:"provisions"`
	Summary     json.RawMessage `json:"summary,omitempty"`
	Version     int64           `json:"version"`
	UpdatedAt   *time.Time      `json:"updatedAt,omitempty"`
	SettledAt   *time.Time      `json:"settledAt,omitempty"`
	Picture     bool            `json:"picture"`
	Journal     []Event         `json:"journal"`
	Credit      string          `json:"credit"`
	// Weather is today's and tomorrow's weather where the town lies (absent before it is founded).
	Weather *WeatherView `json:"weather,omitempty"`
	// Official is the official in office: its temperament and term (its title is Tier.Official).
	Official *OfficialView `json:"official,omitempty"`
	// Neighbours are the town's nearest towns on the region map and how it gets on with each.
	Neighbours []NeighbourView `json:"neighbours"`
	Growth     *GrowthView     `json:"growth,omitempty"`
	// Land is the land the town stands on: its kind and what it does to the town (ag-town-19 on).
	Land *LandView `json:"land,omitempty"`
	// Journeys are the town's shipments by water and air under way or due (atlas_network.go), for the viewer to
	// play at their real times: leaving or arriving on the other town's bearing.
	Journeys   []JourneyView   `json:"journeys,omitempty"`
	Prosperity *ProsperityView `json:"prosperity,omitempty"`
	// Commands are the customer's recent orders to their own town and what became of them (stage 4,
	// commands.go); who runs what is the summary's `control`.
	Commands []CommandView `json:"commands,omitempty"`
}

// GrowthView distinguishes actual construction from assigned development and explains protection.
type GrowthView struct {
	Rule            string  `json:"rule"`
	BuiltHomes      int     `json:"builtHomes"`
	EarnedHomes     int     `json:"earnedHomes"`
	PendingHomes    int     `json:"pendingHomes"`
	Waterworks      int     `json:"waterworks"`
	Power           int     `json:"power"`
	Industry        int     `json:"industry"`
	Protection      float64 `json:"protection"`
	Commitment      int     `json:"commitment"`
	UpgradesPending bool    `json:"upgradesPending"`
	// Quota is the town's 编制 (engine ag-town-17 on); absent until the town is advanced by it.
	Quota *QuotaView `json:"quota,omitempty"`
	// EarnedHouseholds are the households the points have earned, core and districts (ag-town-18 on).
	EarnedHouseholds int `json:"earnedHouseholds"`
	// Metro is the households kept, core and districts, and the districts' quarters; absent before ag-town-18.
	Metro *MetroView `json:"metro,omitempty"`
}

func growthView(l Ladder, points float64, raw json.RawMessage, commitment ...int) *GrowthView {
	var summary Summary
	_ = json.Unmarshal(raw, &summary)
	c := 0
	if len(commitment) > 0 {
		c = commitment[0]
	}
	want := developmentFor(points, c)
	actual := Development{}
	if summary.Development != nil {
		actual = *summary.Development
	}
	earned := int(l.HomesFor(points))
	return &GrowthView{Rule: l.EngineVersion, BuiltHomes: summary.Homes, EarnedHomes: earned, PendingHomes: int(math.Max(0, float64(earned-summary.Homes))), Waterworks: actual.Waterworks, Power: actual.Power, Industry: actual.Industry, Protection: round4(actual.Protection), Commitment: actual.Commitment,
		UpgradesPending: want.Waterworks > actual.Waterworks || want.Power > actual.Power || want.Industry > actual.Industry, Quota: summary.Quota,
		EarnedHouseholds: int(l.HouseholdsFor(points)), Metro: summary.Metro}
}

// ProvisionsView is the town's upkeep, in points: its granary, what keeping it costs, and how much
// of what it has earned it keeps. Before the customer's first day of use nothing is charged: Until
// is absent.
type ProvisionsView struct {
	// Until is when the granary runs (or ran) empty; absent before any use.
	Until *time.Time `json:"until,omitempty"`
	// DaysLeft is days of upkeep at today's size still in the granary (0 when empty).
	DaysLeft float64 `json:"daysLeft"`
	// FamineDays is days since the granary ran empty (0 when fed).
	FamineDays float64 `json:"famineDays"`
	// Granary is the points in the granary (after today's ration when fed).
	Granary float64 `json:"granary"`
	// GranaryCap is the most it holds: days of upkeep for the whole earned town.
	GranaryCap float64 `json:"granaryCap"`
	// UpkeepPerDay is what the town eats a day at today's size.
	UpkeepPerDay float64 `json:"upkeepPerDay"`
	// Aid is the lifetime grain neighbours have sent, in points.
	Aid float64 `json:"aid"`
	// Vitality is the share of the homes earned that the town keeps up, 0 to 1.
	Vitality float64 `json:"vitality"`
	// SustainableShare is the share of the earned town the last 30 days' use keeps (may pass 1).
	SustainableShare float64 `json:"sustainableShare"`
	// Treasury is the town's public fund (公积金): points the full granary could not hold, which its
	// official spends on building, its huddles (碰头会) and aid.
	Treasury float64 `json:"treasury"`
	// Spent30 is what the official spent from the fund over the last 30 days.
	Spent30 float64 `json:"spent30"`
}

// maxShownDays bounds days counted ahead (a tiny town with a large granary would overflow a time).
const maxShownDays = 3650

func round4(v float64) float64 { return math.Round(v*1e4) / 1e4 }

// round6 keeps a small town's daily upkeep (a few hundredths of a point) exact enough to multiply.
func round6(v float64) float64 { return math.Round(v*1e6) / 1e6 }

// provisionsOf words a town's upkeep for its page.
func provisionsOf(up Upkept, now time.Time) ProvisionsView {
	view := ProvisionsView{Vitality: 1}
	view.Aid = round4(up.Aid)
	view.Treasury = round4(up.Purse)
	view.Spent30 = round4(up.Spent30)
	view.GranaryCap = round4(up.GranaryCap)
	view.UpkeepPerDay = round6(up.Upkeep)
	if !up.Started {
		return view
	}
	view.Vitality = round4(up.Vitality)
	view.SustainableShare = round4(up.SustainableShare())
	view.Granary = round4(up.Granary)
	if up.Fed {
		days := float64(maxShownDays)
		if up.Upkeep > 0 {
			days = math.Min(days, up.Granary/up.Upkeep)
		}
		tomorrow := dayStart(dayNumber(now) + 1)
		until := tomorrow.Add(time.Duration(days * float64(24*time.Hour))).Round(time.Second)
		view.Until = &until
		view.DaysLeft = round2(math.Max(0, until.Sub(now).Hours()/24))
		return view
	}
	until := up.RanOut
	view.Until = &until
	view.FamineDays = round2(math.Max(0, now.Sub(until).Hours()/24))
	return view
}

const journalLength = 40

func round2(v float64) float64 { return math.Round(v*100) / 100 }

// MyTown is a customer's town as their page shows it; it makes the town if they have none yet and
// asks for a tick when anything is owed.
func (s *Service) MyTown(ctx context.Context, userID int64) (TownView, error) {
	return s.townView(ctx, userID, true)
}

// townView can inspect an existing customer's town without creating, scheduling or modifying it.
func (s *Service) townView(ctx context.Context, userID int64, create bool) (TownView, error) {
	view := TownView{Enabled: s.Enabled(), Credit: Credit, Journal: []Event{}, Neighbours: []NeighbourView{}}
	if !view.Enabled {
		return view, nil
	}
	if create {
		if err := s.ensure(ctx, userID); err != nil {
			return view, err
		}
	}
	st, err := s.state(ctx, userID)
	if err != nil || st == nil {
		return view, err
	}
	t := st.town
	tier := s.ladder.TierOf(st.up.Points)
	view.Ready = t.SaveGz != nil
	view.CatchingUp = s.needsEngine(st)
	if view.CatchingUp && create {
		if t.CaughtUp {
			// The page saw the town's upkeep change before the ticks did: the next tick takes it.
			if err := s.store.Stale(ctx, userID); err != nil {
				return view, err
			}
		}
		s.Kick()
	}
	view.ID = t.PublicID
	view.Name = t.Name
	view.Tier = &tier
	view.Next = s.ladder.NextTier(st.up.Points)
	view.Progress = s.ladder.Progress(st.up.Points)
	view.Points = round2(st.up.Points)
	view.PointsToday = round2(st.up.Today)
	view.Growth = growthView(s.ladder, st.up.Points, t.Summary, st.activity.Commitment)
	view.Land = landView(t.Summary)
	if journeys, err := s.store.Journeys(ctx, userID, s.now()); err == nil {
		view.Journeys = journeys
	}
	if create {
		if commands, err := s.store.RecentCommands(ctx, userID, commandsRecent); err == nil {
			view.Commands = commands
		}
	}
	view.Prosperity = s.ladder.prosperity(st.activity, st.up, t.Summary, t.CaughtUp && t.EngineVersion == s.ladder.EngineVersion)
	view.Condition = st.up.Condition
	if !view.Ready {
		view.Condition = "founding"
	}
	view.Provisions = provisionsOf(st.up, s.now())
	if len(t.Summary) > 2 {
		view.Summary = t.Summary
	}
	view.Version = t.Version
	if t.SaveGz != nil && !t.UpdatedAt.IsZero() {
		at := t.UpdatedAt
		view.SettledAt = &at
	}
	if t.AdvancedAt.Valid {
		at := t.AdvancedAt.Time
		view.UpdatedAt = &at
	}
	view.Picture = t.PictureAt.Valid
	if view.Journal, err = s.store.Events(ctx, userID, journalLength); err != nil {
		return view, err
	}
	today := s.today()
	area := s.area(t)
	view.Weather = &WeatherView{Today: s.ladder.WeatherOn(today, area[0], area[1]), Tomorrow: s.ladder.WeatherOn(today+1, area[0], area[1])}
	official, term := s.ladder.Official(t.Seed, tier.Index, today)
	view.Official = &OfficialView{Temperament: official.ID, ZH: official.ZH, EN: official.EN, Term: term,
		Since: dayStart(s.ladder.TermStart(t.Seed, term)).Format("2006-01-02"), Until: dayStart(s.ladder.TermStart(t.Seed, term+1)).Format("2006-01-02")}
	if view.Neighbours, err = s.neighbours(ctx, userID); err != nil {
		return view, err
	}
	return view, nil
}

// neighbours are a town's nearest towns on the region map and how it gets on with each.
func (s *Service) neighbours(ctx context.Context, userID int64) ([]NeighbourView, error) {
	out := []NeighbourView{}
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return out, err
	}
	placed := []RegionTown{}
	for _, t := range towns {
		if t.Founded && t.X.Valid && t.Y.Valid {
			placed = append(placed, t)
		}
	}
	relations, err := s.store.Relations(ctx)
	if err != nil {
		return out, err
	}
	now := s.now()
	var me RegionTown
	for _, t := range placed {
		if t.UserID == userID {
			me = t
		}
	}
	for _, n := range neighboursOf(placed)[userID] {
		lo, hi := pairOf(userID, n.UserID)
		rel := drifted(relations[[2]int64{lo, hi}], now)
		out = append(out, NeighbourView{ID: n.PublicID, Name: n.Name, Tier: n.Tier, Condition: n.Condition, Relation: relationView(rel),
			Leaning: leaningView(n.Summary), Severed: severed(rel.Score, me.Summary, n.Summary), Hostile: hostile(rel.Score, me.Summary, n.Summary)})
	}
	return out, nil
}

// Save is a customer's town as the engine saved it (gzipped save-file JSON) and its version.
func (s *Service) Save(ctx context.Context, userID int64) ([]byte, int64, error) {
	if !s.Enabled() {
		return nil, 0, nil
	}
	t, err := s.store.Town(ctx, userID)
	if err != nil || t == nil {
		return nil, 0, err
	}
	return t.SaveGz, t.Version, nil
}

// RegionEntry is one town on the region map: a generated name and nothing about its customer.
// Other towns show only a size bucket; exact homes only for the reader's own town.
type RegionEntry struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Tier      int    `json:"tier"`
	Condition string `json:"condition"`
	X         int    `json:"x"`
	Y         int    `json:"y"`
	Size      int    `json:"size"`
	Homes     *int   `json:"homes,omitempty"`
	Mine      bool   `json:"mine"`
	// Leaning is the town's 热度 and 派性 in the campaign (ag-town-21 on), in steps of five, for the map's overlay;
	// Events the kinds of its events today, gravest first (at most three).
	Leaning *LeaningView `json:"leaning,omitempty"`
	Events  []string     `json:"events,omitempty"`
}

// LeaningView is a town's place in the campaign, rounded: its 热度 (0–100) and 派性 (−100 保守 … +100 造反).
type LeaningView struct {
	Fervour   int `json:"fervour"`
	Alignment int `json:"alignment"`
}

func leaningView(s Summary) *LeaningView {
	f, a, ok := leaning(s)
	if !ok {
		return nil
	}
	step := func(v float64) int { return int(math.Round(v/5) * 5) }
	return &LeaningView{Fervour: step(f), Alignment: step(a)}
}

// sizeOf buckets a town's homes into 1, 2 or 3, so others' sizes say little about their spend.
func sizeOf(homes int) int {
	switch {
	case homes <= 15:
		return 1
	case homes <= 50:
		return 2
	default:
		return 3
	}
}

// RegionNews is one dealing between neighbours, by town names. fromMine and toMine mark the
// reader's own town; news between other towns is dated to the day only.
type RegionNews struct {
	At     time.Time `json:"at"`
	Kind   string    `json:"kind"`
	From   string    `json:"from"`
	To     string    `json:"to"`
	Good   string    `json:"good,omitempty"`
	Amount float64   `json:"amount,omitempty"`
	// Days is grain as days of the receiving town's food (aid only).
	Days float64 `json:"days,omitempty"`
	// Got and GotAmount are what came back in a two-way trade (barter only).
	Got       string  `json:"got,omitempty"`
	GotAmount float64 `json:"gotAmount,omitempty"`
	FromMine  bool    `json:"fromMine"`
	ToMine    bool    `json:"toMine"`
	fromID    string
	toID      string
}

// RegionView is the shared map. Relations are how the towns at either end of each link get on.
type RegionView struct {
	Enabled   bool             `json:"enabled"`
	Size      int              `json:"size"`
	Towns     []RegionEntry    `json:"towns"`
	Links     [][2]string      `json:"links"`
	Relations []RegionRelation `json:"relations"`
	News      []RegionNews     `json:"news"`
}

// RegionRelation is how two linked towns get on (by public ids, as in Links).
type RegionRelation struct {
	A        string       `json:"a"`
	B        string       `json:"b"`
	Relation RelationView `json:"relation"`
	// Severed: broken off over the campaign (断交, no dealings); Hostile: they may clash (武斗). See ideology.go.
	Severed bool `json:"severed,omitempty"`
	Hostile bool `json:"hostile,omitempty"`
}

// RelationView is a relation as the page shows it: its score (-100 to 100) and level (strained,
// distant, acquainted, friendly, twinned).
type RelationView struct {
	Score float64 `json:"score"`
	Level string  `json:"level"`
}

func relationView(r Relation) RelationView {
	return RelationView{Score: math.Round(r.Score), Level: relationLevel(r.Score)}
}

// WeatherView is the weather where the town lies, today and tomorrow (Asia/Shanghai days).
type WeatherView struct {
	Today    Weather `json:"today"`
	Tomorrow Weather `json:"tomorrow"`
}

// OfficialView is the official in office: its temperament, its term (since, until the next term
// begins) and whether it keeps fire watches.
type OfficialView struct {
	Temperament string `json:"temperament"`
	ZH          string `json:"zh"`
	EN          string `json:"en"`
	Term        int64  `json:"term"`
	Since       string `json:"since"`
	Until       string `json:"until"`
}

// NeighbourView is one of the town's nearest towns: a generated name, its tier and condition, and
// how the two get on.
type NeighbourView struct {
	ID        string       `json:"id"`
	Name      string       `json:"name"`
	Tier      int          `json:"tier"`
	Condition string       `json:"condition"`
	Relation  RelationView `json:"relation"`
	// Leaning, Severed and Hostile: the neighbour's place in the campaign and what it does between the two (ideology.go).
	Leaning *LeaningView `json:"leaning,omitempty"`
	Severed bool         `json:"severed,omitempty"`
	Hostile bool         `json:"hostile,omitempty"`
}

// Region is the shared map as one customer sees it (their own town marked).
func (s *Service) Region(ctx context.Context, userID int64) (RegionView, error) {
	view := RegionView{Enabled: s.Enabled(), Size: RegionSize, Towns: []RegionEntry{}, Links: [][2]string{}, Relations: []RegionRelation{}, News: []RegionNews{}}
	if !view.Enabled {
		return view, nil
	}
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return view, err
	}
	placed := []RegionTown{}
	for _, t := range towns {
		if !t.Founded || !t.X.Valid || !t.Y.Valid {
			continue
		}
		placed = append(placed, t)
		entry := RegionEntry{ID: t.PublicID, Name: t.Name, Tier: t.Tier, Condition: t.Condition,
			X: int(t.X.Int64), Y: int(t.Y.Int64), Size: sizeOf(t.Summary.Homes), Mine: t.UserID == userID, Leaning: leaningView(t.Summary), Events: eventsOf(t.Summary)}
		if entry.Mine {
			homes := t.Summary.Homes
			entry.Homes = &homes
		}
		view.Towns = append(view.Towns, entry)
	}
	relations, err := s.store.Relations(ctx)
	if err != nil {
		return view, err
	}
	now := s.now()
	seen := map[[2]string]bool{}
	for id, ns := range neighboursOf(placed) {
		var from string
		for _, t := range placed {
			if t.UserID == id {
				from = t.PublicID
			}
		}
		for _, n := range ns {
			pair := [2]string{from, n.PublicID}
			if pair[0] > pair[1] {
				pair = [2]string{pair[1], pair[0]}
			}
			if !seen[pair] {
				seen[pair] = true
				view.Links = append(view.Links, pair)
				lo, hi := pairOf(id, n.UserID)
				rel := drifted(relations[[2]int64{lo, hi}], now)
				var me RegionTown
				for _, t := range placed {
					if t.UserID == id {
						me = t
					}
				}
				view.Relations = append(view.Relations, RegionRelation{A: pair[0], B: pair[1], Relation: relationView(rel),
					Severed: severed(rel.Score, me.Summary, n.Summary), Hostile: hostile(rel.Score, me.Summary, n.Summary)})
			}
		}
	}
	sort.Slice(view.Links, func(i, j int) bool { return view.Links[i][0]+view.Links[i][1] < view.Links[j][0]+view.Links[j][1] })
	sort.Slice(view.Relations, func(i, j int) bool {
		return view.Relations[i].A+view.Relations[i].B < view.Relations[j].A+view.Relations[j].B
	})
	if view.News, err = s.store.RegionNews(ctx, 20); err != nil {
		return view, err
	}
	mine := ""
	for _, t := range towns {
		if t.UserID == userID {
			mine = t.PublicID
		}
	}
	for i := range view.News {
		n := &view.News[i]
		n.FromMine = mine != "" && n.fromID == mine
		n.ToMine = mine != "" && n.toID == mine
		if !n.FromMine && !n.ToMine {
			day := n.At.In(shanghai)
			n.At = time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, shanghai)
		}
	}
	return view, nil
}

// StateView is the light check the sidebar makes on every page: whether the town is on, and the
// customer's town in a line. It never makes a town or asks for a tick.
type StateView struct {
	Enabled   bool   `json:"enabled"`
	Ready     bool   `json:"ready"`
	Name      string `json:"name,omitempty"`
	Tier      int    `json:"tier"`
	Condition string `json:"condition,omitempty"`
}

// State is the customer's town in a line (see StateView).
func (s *Service) State(ctx context.Context, userID int64) (StateView, error) {
	view := StateView{Enabled: s.Enabled()}
	if !view.Enabled {
		return view, nil
	}
	t, err := s.store.Town(ctx, userID)
	if err != nil || t == nil {
		return view, err
	}
	view.Ready = t.SaveGz != nil
	view.Name = t.Name
	view.Tier = t.Tier
	view.Condition = t.Condition
	if !view.Ready {
		view.Condition = "founding"
	}
	return view, nil
}

// LandView is the land a town stands on, as the engine read it: its kind (riverPlain, farmland, plain,
// hills, mountain, forest, desert, marsh, coast), five multipliers around 1, how harsh it is (0 to 1),
// and whether it was drawn from the seed (no place in the world yet).
type LandView struct {
	Kind      string  `json:"kind"`
	Fertility float64 `json:"fertility"`
	Water     float64 `json:"water"`
	Timber    float64 `json:"timber"`
	Stone     float64 `json:"stone"`
	Fish      float64 `json:"fish"`
	Harshness float64 `json:"harshness"`
	River     bool    `json:"river"`
	Coast     bool    `json:"coast"`
	Lake      bool    `json:"lake"`
	Drawn     bool    `json:"drawn"`
	// Livelihood is how the town lives on this land (absent before ag-town-19).
	Livelihood *Livelihood `json:"livelihood,omitempty"`
	// Plan is the land drawn into the town: its river, bridges, terminals and what blocks building (absent before
	// the land plan).
	Plan *LandPlanSummary `json:"plan,omitempty"`
}

func landView(raw json.RawMessage) *LandView {
	var summary Summary
	if json.Unmarshal(raw, &summary) != nil || summary.Geography == nil {
		return nil
	}
	g := summary.Geography
	return &LandView{Kind: g.Kind, Fertility: g.Fertility, Water: g.Water, Timber: g.Timber, Stone: g.Stone, Fish: g.Fish,
		Harshness: g.Harshness, River: g.Facts.River, Coast: g.Facts.Coast, Lake: g.Facts.Lake, Drawn: g.Drawn, Livelihood: summary.Livelihood, Plan: summary.Land}
}
