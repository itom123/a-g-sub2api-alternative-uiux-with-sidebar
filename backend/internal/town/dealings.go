package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"sort"
	"time"
)

// Neighbourly dealings (邻里互助): what a customer may do with their town's neighbours themselves, beside
// what the town's official does on its own (region.go). The customer's own town stays watch-only (its
// official builds it, as their use of AG earns); these are the one hand a customer has in the region.
//
// Anonymous: a neighbour is known by its generated name and public id, never by who uses it; nobody can
// invite or name anyone, or see another customer's town beyond the region map's coarse view. In-game
// only: grain from the public fund (公积金) for a hungry neighbour's granary (援粮), a gift of goods (赠送),
// or a two-way trade (互换) the neighbour's customer must accept. Nothing here touches a customer's
// points (what grows a town), their balance, or anything paid; a neighbour's grain feeds a granary,
// never a town's growth.
//
// Pace: each kind once a day per pair of towns (`interactEvery`), and aid and gifts share their turn with
// the officials' own, so a customer's hand and the official's never double up. A barter stays open two
// days (`offerLife`); the first answer (accept, decline, or the offerer's withdrawal) settles it. Goods
// change hands at each town's next engine call, as the officials' do; grain at once, as theirs does.
const (
	// giftMost is the most of a good one gift sends; barterMost the most of a good either side of a barter.
	giftMost   = 10
	barterMost = 20
	offerLife  = 48 * time.Hour
	// aidLeast and aidMost bound the days of a neighbour's upkeep one aid may send.
	aidLeast = 0.25
	aidMost  = 0.5
)

// dealGoods are the goods a town holds, as the engine names them (its `goodIds`, in its order).
var dealGoods = []string{"wood", "planks", "stone", "ore", "tools", "fish", "smoked", "wheat", "flour", "bread", "wool", "cloth", "furniture"}

func isGood(g string) bool {
	for _, known := range dealGoods {
		if g == known {
			return true
		}
	}
	return false
}

// DealingError is a dealing the rules do not allow now. Reason is a code the page words:
// notFounded, notNeighbour, notNeeded, noFund, full, waiting, noGoods, theyLack, badGood, badAmount,
// sameGood, noOffer, expired, settled.
type DealingError struct {
	Reason string
	// Next is when a dealing that must wait may be made again.
	Next *time.Time
}

func (e *DealingError) Error() string { return "town dealing refused: " + e.Reason }

func refuse(reason string) error { return &DealingError{Reason: reason} }

// GoodAmount is an amount of one good.
type GoodAmount struct {
	Good   string `json:"good"`
	Amount int    `json:"amount"`
}

// DealingAction is whether one kind of dealing can be made with a neighbour now, and if not, why
// (a DealingError reason) and when it may be made again.
type DealingAction struct {
	Can  bool       `json:"can"`
	Why  string     `json:"why,omitempty"`
	Next *time.Time `json:"next,omitempty"`
}

// AidPreview is what aid would send now: days of the neighbour's food, from the public fund.
type AidPreview struct {
	DealingAction
	// Points are drawn from the sender's public fund, point for point; Days are the same grain as days
	// of the neighbour's upkeep (which reads better than a few hundredths of a point).
	Points float64 `json:"points"`
	Days   float64 `json:"days"`
	// MostPoints and MostDays are the same for the most one aid may send (`aidMost` days, within the fund).
	MostPoints float64 `json:"mostPoints"`
	MostDays   float64 `json:"mostDays"`
}

// DealingNeighbour is a neighbour as the dealings panel shows it: what the region map shows, the goods it
// is short of and has plenty of (names only, no amounts), and what can be done with it now.
type DealingNeighbour struct {
	NeighbourView
	Short []string      `json:"short"`
	Spare []string      `json:"spare"`
	Aid   AidPreview    `json:"aid"`
	Gift  DealingAction `json:"gift"`
	Offer DealingAction `json:"offer"`
}

// OfferView is an open barter: Give is what the offering town sends, Want what it asks for. Incoming:
// the reader's town was offered it (and may accept or decline); else the reader's town made it.
type OfferView struct {
	ID       string     `json:"id"`
	Incoming bool       `json:"incoming"`
	With     string     `json:"with"`
	WithID   string     `json:"withId"`
	Give     GoodAmount `json:"give"`
	Want     GoodAmount `json:"want"`
	At       time.Time  `json:"at"`
	Until    time.Time  `json:"until"`
}

// DealingsView is the dealings panel: the reader's public fund and goods to deal in, its neighbours (the
// towns linked with it on the region map) and its open barters.
type DealingsView struct {
	Enabled bool `json:"enabled"`
	Ready   bool `json:"ready"`
	// Fund is the reader's public fund (公积金) in points; Stock the goods it can deal in (in store, less
	// what is already promised to neighbours).
	Fund       float64            `json:"fund"`
	Stock      map[string]int     `json:"stock"`
	GiftMost   int                `json:"giftMost"`
	BarterMost int                `json:"barterMost"`
	AidDays    [2]float64         `json:"aidDays"`
	Neighbours []DealingNeighbour `json:"neighbours"`
	Offers     []OfferView        `json:"offers"`
	InTransit  []ShipmentView     `json:"inTransit"`
}

type ShipmentView struct {
	Good      string     `json:"good"`
	Amount    int        `json:"amount"`
	State     string     `json:"state"`
	ArrivesAt *time.Time `json:"arrivesAt,omitempty"`
	// Mode is the way it comes (cart, barge, ship or air; empty before the network).
	Mode string `json:"mode,omitempty"`
}

// ── The rules, as plain functions ───────────────────────────────────────────

// available is how much of a good a town can still deal: its store at its last engine call, less what it
// has promised and not yet sent (pending goods out), never below none.
func available(stock, pending map[string]int, good string) int {
	return int(math.Max(0, float64(stock[good]+min(0, pending[good]))))
}

// aidRefusal is why a town may not send grain to a neighbour now ("" when it may): the neighbour must be
// going hungry, the sender's fund have something in it, and the neighbour's granary not yet have had all
// the help it may take today.
func aidRefusal(their RegionTown, fund, upkeep, givenToday float64) string {
	switch {
	case !starvingCondition(their.Condition) || upkeep <= 0:
		return "notNeeded"
	case fund <= 1e-4:
		return "noFund"
	case givenToday >= aidLimitOfUpkeep*upkeep-1e-9:
		return "full"
	}
	return ""
}

// aidPoints are the points an aid of `days` sends: days of the neighbour's upkeep, no more than the
// sender's fund or what the neighbour may still take today.
func aidPoints(days, fund, upkeep, givenToday float64) float64 {
	days = math.Max(aidLeast, math.Min(aidMost, days))
	points := math.Min(days*upkeep, math.Min(fund, aidLimitOfUpkeep*upkeep-givenToday))
	return math.Max(0, math.Floor(points*1e4)/1e4)
}

// amountRefusal is why an amount of a good may not be sent ("" when it may).
func amountRefusal(g GoodAmount, most, have int) string {
	switch {
	case !isGood(g.Good):
		return "badGood"
	case g.Amount < 1 || g.Amount > most:
		return "badAmount"
	case have < g.Amount:
		return "noGoods"
	}
	return ""
}

// offerRefusal is why a barter may not be offered ("" when it may): two different goods, each within
// bounds, and the offering town has what it gives.
func offerRefusal(give, want GoodAmount, have int) string {
	if give.Good == want.Good && isGood(give.Good) {
		return "sameGood"
	}
	if !isGood(want.Good) {
		return "badGood"
	}
	if want.Amount < 1 || want.Amount > barterMost {
		return "badAmount"
	}
	return amountRefusal(give, barterMost, have)
}

// short and spare are a town's goods it is short of, and has plenty of (names only).
func shortOf(stock map[string]int) []string {
	out := []string{}
	for _, g := range dealGoods {
		if stock[g] <= tradeShortage {
			out = append(out, g)
		}
	}
	return out
}

func spareOf(stock map[string]int) []string {
	out := []string{}
	for _, g := range dealGoods {
		if stock[g] >= tradeSurplus {
			out = append(out, g)
		}
	}
	return out
}

// linkedWith are the towns linked with a town on the region map: its own nearest, then those whose
// nearest it is (each once, nearest first, then by public id).
func linkedWith(placed []RegionTown, userID int64) []RegionTown {
	neighbours := neighboursOf(placed)
	out := append([]RegionTown(nil), neighbours[userID]...)
	seen := map[int64]bool{userID: true}
	for _, t := range out {
		seen[t.UserID] = true
	}
	others := []RegionTown{}
	for _, t := range placed {
		if seen[t.UserID] {
			continue
		}
		for _, n := range neighbours[t.UserID] {
			if n.UserID == userID {
				others = append(others, t)
				seen[t.UserID] = true
				break
			}
		}
	}
	sort.Slice(others, func(i, j int) bool { return others[i].PublicID < others[j].PublicID })
	return append(out, others...)
}

// ── The store ───────────────────────────────────────────────────────────────

// newOfferID is a fresh offer id: 32 hex characters.
func newOfferID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func validOfferID(id string) bool {
	if len(id) != 32 {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

// LinkAt is when `from` last dealt with `to` in this way (zero when never).
func (s Store) LinkAt(ctx context.Context, from, to int64, kind string) (time.Time, error) {
	var at time.Time
	err := s.read().QueryRowContext(ctx, `SELECT at FROM town_region_links WHERE from_user = $1 AND to_user = $2 AND kind = $3`, from, to, kind).Scan(&at)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, nil
	}
	return at, err
}

// AidOn is the grain neighbours have sent a town so far on a day (Asia/Shanghai).
func (s Store) AidOn(ctx context.Context, userID int64, at time.Time) (float64, error) {
	var points float64
	err := s.read().QueryRowContext(ctx, `SELECT COALESCE(SUM(aid_points), 0)::float8 FROM town_aid_daily WHERE user_id = $1 AND bucket_date = $2::date`,
		userID, at.In(shanghai).Format("2006-01-02")).Scan(&points)
	return points, err
}

// Offers are a town's open barter offers (made and received, unsettled, younger than `since`), newest first.
func (s Store) Offers(ctx context.Context, userID int64, since time.Time) ([]Event, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT x.id,x.from_user,x.give_good,x.give_amount,x.want_good,x.want_amount,x.created_at,x.expires_at,
  f.name,f.public_id::text,t.name,t.public_id::text FROM town_transfers x
  JOIN towns f ON f.user_id=x.from_user JOIN towns t ON t.user_id=x.to_user
  JOIN users fu ON fu.id=x.from_user AND fu.deleted_at IS NULL
  JOIN users tu ON tu.id=x.to_user AND tu.deleted_at IS NULL
  WHERE (x.from_user=$1 OR x.to_user=$1) AND x.state='reserved' AND x.created_at>$2 AND x.expires_at>$3
  ORDER BY x.created_at DESC,x.id LIMIT 40`, userID, since, since.Add(offerLife))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []Event{}
	for rows.Next() {
		var d offerData
		var from int64
		var at time.Time
		var fromName, fromID, toName, toID string
		if err := rows.Scan(&d.Offer, &from, &d.Give.Good, &d.Give.Amount, &d.Want.Good, &d.Want.Amount, &at, &d.Until, &fromName, &fromID, &toName, &toID); err != nil {
			return nil, err
		}
		d.Kind, d.With, d.WithID = "offerMade", toName, toID
		if from != userID {
			d.Kind, d.With, d.WithID = "offerReceived", fromName, fromID
		}
		data, err := json.Marshal(d)
		if err != nil {
			return nil, err
		}
		out = append(out, Event{At: at, Kind: d.Kind, Data: data})
	}
	return out, rows.Err()
}

// dealingPlace is a customer's town in the region, for its dealings: the town, the towns linked with it
// on the map, its relations with each, and its public fund and goods.
type dealingPlace struct {
	me        RegionTown
	row       *TownRow
	all       []RegionTown
	linked    []RegionTown
	relations map[[2]int64]Relation
	fund      float64
}

func (p *dealingPlace) neighbour(publicID string) (RegionTown, bool) {
	for _, t := range p.linked {
		if t.PublicID == publicID {
			return t, true
		}
	}
	return RegionTown{}, false
}

func (p *dealingPlace) stock(good string) int {
	return available(p.me.Summary.Stock, p.row.PendingGoods, good)
}

// place finds a customer's town in the region; nil when it is not founded and on the map yet.
func (s *Service) place(ctx context.Context, userID int64) (*dealingPlace, error) {
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return nil, err
	}
	placed := []RegionTown{}
	var me *RegionTown
	for i, t := range towns {
		if t.Founded && t.X.Valid && t.Y.Valid {
			placed = append(placed, t)
			if t.UserID == userID {
				me = &towns[i]
			}
		}
	}
	if me == nil {
		return nil, nil
	}
	st, err := s.state(ctx, userID)
	if err != nil || st == nil {
		return nil, err
	}
	relations, err := s.store.Relations(ctx)
	if err != nil {
		return nil, err
	}
	return &dealingPlace{me: *me, row: st.town, all: placed, linked: linkedWith(placed, userID), relations: relations, fund: st.up.Purse}, nil
}

// due says whether a kind of dealing between two towns is open now, and if not when it opens.
func (s *Service) due(ctx context.Context, from, to int64, kind string) (bool, *time.Time, error) {
	at, err := s.store.LinkAt(ctx, from, to, kind)
	if err != nil || at.IsZero() {
		return err == nil, nil, err
	}
	next := at.Add(interactEvery)
	if s.now().Before(next) {
		return false, &next, nil
	}
	return true, nil, nil
}

// Dealings is the dealings panel for a customer's town (see DealingsView).
func (s *Service) Dealings(ctx context.Context, userID int64) (DealingsView, error) {
	view := DealingsView{Enabled: s.Enabled(), Stock: map[string]int{}, GiftMost: giftMost, BarterMost: barterMost, AidDays: [2]float64{aidLeast, aidMost},
		Neighbours: []DealingNeighbour{}, Offers: []OfferView{}}
	if !view.Enabled {
		return view, nil
	}
	p, err := s.place(ctx, userID)
	if err != nil || p == nil {
		return view, err
	}
	view.Ready = true
	view.InTransit, err = s.store.IncomingShipments(ctx, userID, s.now())
	if err != nil {
		return view, err
	}
	view.Fund = round4(p.fund)
	for _, g := range dealGoods {
		if n := p.stock(g); n > 0 {
			view.Stock[g] = n
		}
	}
	now := s.now()
	for _, n := range p.linked {
		lo, hi := pairOf(userID, n.UserID)
		rel := drifted(p.relations[[2]int64{lo, hi}], now)
		entry := DealingNeighbour{
			NeighbourView: NeighbourView{ID: n.PublicID, Name: n.Name, Tier: n.Tier, Condition: n.Condition, Relation: relationView(rel),
				Leaning: leaningView(n.Summary), Severed: severed(rel.Score, p.me.Summary, n.Summary), Hostile: hostile(rel.Score, p.me.Summary, n.Summary)},
			Short: shortOf(n.Summary.Stock), Spare: spareOf(n.Summary.Stock),
		}
		// 断交 (ideology.go): nothing passes between them while it lasts.
		if entry.Severed {
			entry.Aid.Why, entry.Gift.Why, entry.Offer.Why = "severed", "severed", "severed"
			view.Neighbours = append(view.Neighbours, entry)
			continue
		}
		// Grain: the neighbour's need, the fund, and what its granary may still take today.
		upkeep := s.ladder.UpkeepFor(n.KeptHomes)
		given := 0.0
		if starvingCondition(n.Condition) {
			if given, err = s.store.AidOn(ctx, n.UserID, now); err != nil {
				return view, err
			}
		}
		if why := aidRefusal(n, p.fund, upkeep, given); why != "" {
			entry.Aid.Why = why
		} else if ok, next, err := s.due(ctx, userID, n.UserID, "aid"); err != nil {
			return view, err
		} else if !ok {
			entry.Aid.Why, entry.Aid.Next = "waiting", next
		} else {
			entry.Aid.Can = true
		}
		if entry.Aid.Why == "" || entry.Aid.Why == "waiting" {
			entry.Aid.Points = aidPoints(aidLeast, p.fund, upkeep, given)
			entry.Aid.MostPoints = aidPoints(aidMost, p.fund, upkeep, given)
			if upkeep > 0 {
				entry.Aid.Days = round2(entry.Aid.Points / upkeep)
				entry.Aid.MostDays = round2(entry.Aid.MostPoints / upkeep)
			}
		}
		for _, action := range []struct {
			kind string
			into *DealingAction
		}{{"trade", &entry.Gift}, {"offer", &entry.Offer}} {
			ok, next, err := s.due(ctx, userID, n.UserID, action.kind)
			if err != nil {
				return view, err
			}
			switch {
			case !ok:
				action.into.Why, action.into.Next = "waiting", next
			case len(view.Stock) == 0:
				action.into.Why = "noGoods"
			default:
				action.into.Can = true
			}
		}
		view.Neighbours = append(view.Neighbours, entry)
	}
	offers, err := s.store.Offers(ctx, userID, now.Add(-offerLife))
	if err != nil {
		return view, err
	}
	for _, e := range offers {
		view.Offers = append(view.Offers, offerViewOf(e))
	}
	return view, nil
}

// offerData is an offer as both towns' journals keep it.
type offerData struct {
	Kind   string     `json:"kind"`
	Offer  string     `json:"offer"`
	With   string     `json:"with"`
	WithID string     `json:"withId"`
	Give   GoodAmount `json:"give"`
	Want   GoodAmount `json:"want"`
	Until  time.Time  `json:"until"`
}

func offerViewOf(e Event) OfferView {
	var d offerData
	_ = json.Unmarshal(e.Data, &d)
	return OfferView{ID: d.Offer, Incoming: e.Kind == "offerReceived", With: d.With, WithID: d.WithID, Give: d.Give, Want: d.Want, At: e.At, Until: d.Until}
}

// dealingStart is what every dealing begins with: the customer's town on the map, and the neighbour
// they named among the towns linked with it.
func (s *Service) dealingStart(ctx context.Context, userID int64, to string) (*dealingPlace, RegionTown, error) {
	if !s.Enabled() {
		return nil, RegionTown{}, refuse("notFounded")
	}
	p, err := s.place(ctx, userID)
	if err != nil {
		return nil, RegionTown{}, err
	}
	if p == nil {
		return nil, RegionTown{}, refuse("notFounded")
	}
	n, ok := p.neighbour(to)
	if !ok {
		return nil, RegionTown{}, refuse("notNeighbour")
	}
	// 断交 (ideology.go): towns that have broken off over the campaign do not deal, by their officials or customers.
	lo, hi := pairOf(p.me.UserID, n.UserID)
	if severed(drifted(p.relations[[2]int64{lo, hi}], s.now()).Score, p.me.Summary, n.Summary) {
		return nil, RegionTown{}, refuse("severed")
	}
	return p, n, nil
}

// Public commands require an explicit request key. Variadic form keeps source compatibility for
// internal callers, but a missing key is refused rather than silently creating a new intent.
func (s *Service) SendAid(ctx context.Context, userID int64, to string, days float64, keys ...string) error {
	if !s.Enabled() {
		return refuse("notFounded")
	}
	if len(keys) != 1 {
		return refuse("requestKey")
	}
	return s.transferAid(ctx, userID, to, days, keys[0], true)
}
func (s *Service) SendGift(ctx context.Context, userID int64, to string, gift GoodAmount, keys ...string) error {
	if !s.Enabled() {
		return refuse("notFounded")
	}
	if len(keys) != 1 {
		return refuse("requestKey")
	}
	return s.dispatchGoods(ctx, userID, to, gift, GoodAmount{}, keys[0], "gift", "trade", true, giftGain)
}
func (s *Service) OfferBarter(ctx context.Context, userID int64, to string, give, want GoodAmount, keys ...string) (OfferView, error) {
	if !s.Enabled() {
		return OfferView{}, refuse("notFounded")
	}
	if len(keys) != 1 {
		return OfferView{}, refuse("requestKey")
	}
	return s.reserveOffer(ctx, userID, to, give, want, keys[0])
}
func (s *Service) AnswerOffer(ctx context.Context, userID int64, offer, answer string, keys ...string) error {
	if !s.Enabled() {
		return refuse("notFounded")
	}
	if len(keys) != 1 {
		return refuse("requestKey")
	}
	return s.answerReservedOffer(ctx, userID, offer, answer, keys[0])
}
