package town

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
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
	// offerKeep is how long a settled offer's claim is kept (its offer long expired), before it is pruned.
	offerKeep = 7 * 24 * time.Hour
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
	return math.Max(0, math.Round(points*1e4)/1e4)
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

// offerClaim is the link kind that settles an offer (town_region_links.kind holds 16 characters).
func offerClaim(offer string) string { return "o:" + offer }

// newOfferID is a fresh offer id: 12 hex characters.
func newOfferID() (string, error) {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func validOfferID(id string) bool {
	if len(id) != 12 {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

// LinkAt is when `from` last dealt with `to` in this way (zero when never).
func (s Store) LinkAt(ctx context.Context, from, to int64, kind string) (time.Time, error) {
	var at time.Time
	err := s.DB.QueryRowContext(ctx, `SELECT at FROM town_region_links WHERE from_user = $1 AND to_user = $2 AND kind = $3`, from, to, kind).Scan(&at)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, nil
	}
	return at, err
}

// AidOn is the grain neighbours have sent a town so far on a day (Asia/Shanghai).
func (s Store) AidOn(ctx context.Context, userID int64, at time.Time) (float64, error) {
	var points float64
	err := s.DB.QueryRowContext(ctx, `SELECT COALESCE(SUM(aid_points), 0)::float8 FROM town_aid_daily WHERE user_id = $1 AND bucket_date = $2::date`,
		userID, at.In(shanghai).Format("2006-01-02")).Scan(&points)
	return points, err
}

// ClaimOffer settles a barter offer once: true for its first answer only.
func (s Store) ClaimOffer(ctx context.Context, from, to int64, offer string) (bool, error) {
	res, err := s.DB.ExecContext(ctx, `INSERT INTO town_region_links (from_user, to_user, kind, at) VALUES ($1, $2, $3, NOW()) ON CONFLICT (from_user, to_user, kind) DO NOTHING`,
		from, to, offerClaim(offer))
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// PruneOffers forgets the claims of offers settled long ago (their offers expired well before).
func (s Store) PruneOffers(ctx context.Context) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM town_region_links WHERE kind LIKE 'o:%' AND at < NOW() - $1::interval`, fmt.Sprintf("%d seconds", int64(offerKeep/time.Second)))
	return err
}

// Offers are a town's open barter offers (made and received, unsettled, younger than `since`), newest first.
func (s Store) Offers(ctx context.Context, userID int64, since time.Time) ([]Event, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT e.at, e.kind, e.data FROM town_events e
		WHERE e.user_id = $1 AND e.kind IN ('offerMade', 'offerReceived') AND e.at > $2
		AND NOT EXISTS (SELECT 1 FROM town_region_links l WHERE l.kind = 'o:' || (e.data->>'offer'))
		ORDER BY e.at DESC, e.id DESC LIMIT 40`, userID, since)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []Event{}
	for rows.Next() {
		var e Event
		var data []byte
		if err := rows.Scan(&e.At, &e.Kind, &data); err != nil {
			return nil, err
		}
		e.Data = json.RawMessage(data)
		out = append(out, e)
	}
	return out, rows.Err()
}

// Offer is one barter offer a town received (or made), by its id, whether settled or not.
func (s Store) Offer(ctx context.Context, userID int64, kind, offer string) (*Event, error) {
	var e Event
	var data []byte
	err := s.DB.QueryRowContext(ctx, `SELECT at, kind, data FROM town_events WHERE user_id = $1 AND kind = $2 AND data->>'offer' = $3 ORDER BY at DESC LIMIT 1`,
		userID, kind, offer).Scan(&e.At, &e.Kind, &data)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	e.Data = json.RawMessage(data)
	return &e, nil
}

// BumpRelation changes a pair's relation by `change` from where it stands now (drifted toward nothing
// since it last changed), in one transaction, and returns it before and after.
func (s Store) BumpRelation(ctx context.Context, a, b int64, change float64, now time.Time) (Relation, Relation, error) {
	lo, hi := pairOf(a, b)
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return Relation{}, Relation{}, err
	}
	defer func() { _ = tx.Rollback() }()
	var r Relation
	err = tx.QueryRowContext(ctx, `SELECT score, deals, updated_at FROM town_relations WHERE a_user = $1 AND b_user = $2 FOR UPDATE`, lo, hi).Scan(&r.Score, &r.Deals, &r.UpdatedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Relation{}, Relation{}, err
	}
	was := drifted(r, now)
	is := was
	is.Score = math.Max(-100, math.Min(100, was.Score+change))
	if change > 0 {
		is.Deals++
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO town_relations (a_user, b_user, score, deals, updated_at) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (a_user, b_user) DO UPDATE SET score = EXCLUDED.score, deals = EXCLUDED.deals, updated_at = EXCLUDED.updated_at`,
		lo, hi, is.Score, is.Deals, is.UpdatedAt); err != nil {
		return Relation{}, Relation{}, err
	}
	return was, is, tx.Commit()
}

// ── The service ─────────────────────────────────────────────────────────────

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
	view.Fund = round4(p.fund)
	for _, g := range dealGoods {
		if n := p.stock(g); n > 0 {
			view.Stock[g] = n
		}
	}
	now := s.now()
	for _, n := range p.linked {
		lo, hi := pairOf(userID, n.UserID)
		entry := DealingNeighbour{
			NeighbourView: NeighbourView{ID: n.PublicID, Name: n.Name, Tier: n.Tier, Condition: n.Condition, Relation: relationView(drifted(p.relations[[2]int64{lo, hi}], now))},
			Short:         shortOf(n.Summary.Stock), Spare: spareOf(n.Summary.Stock),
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

// bump changes how two towns get on after a dealing, and tells both when the level changes.
func (s *Service) bump(ctx context.Context, a, b RegionTown, change float64, reason string) error {
	was, is, err := s.store.BumpRelation(ctx, a.UserID, b.UserID, change, s.now())
	if err != nil {
		return err
	}
	if relationLevel(was.Score) == relationLevel(is.Score) {
		return nil
	}
	now, level, score := s.now(), relationLevel(is.Score), math.Round(is.Score)
	_ = s.store.AppendEvents(ctx, a.UserID, []Event{{At: now, Kind: "relationChanged", Data: eventData(map[string]any{"kind": "relationChanged", "with": b.Name, "withId": b.PublicID, "level": level, "was": relationLevel(was.Score), "score": score, "reason": reason})}})
	_ = s.store.AppendEvents(ctx, b.UserID, []Event{{At: now, Kind: "relationChanged", Data: eventData(map[string]any{"kind": "relationChanged", "with": a.Name, "withId": a.PublicID, "level": level, "was": relationLevel(was.Score), "score": score, "reason": reason})}})
	return nil
}

// claim takes a pair's turn for a kind of dealing, or says when it opens again.
func (s *Service) claim(ctx context.Context, from, to int64, kind string) error {
	ok, err := s.store.LinkDue(ctx, from, to, kind, interactEvery)
	if err != nil {
		return err
	}
	if !ok {
		_, next, err := s.due(ctx, from, to, kind)
		if err != nil {
			return err
		}
		return &DealingError{Reason: "waiting", Next: next}
	}
	return nil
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
	return p, n, nil
}

// SendAid sends grain from the customer's public fund to a hungry neighbour's granary: `days` (a quarter
// to half) of its upkeep, within what it may take today.
func (s *Service) SendAid(ctx context.Context, userID int64, to string, days float64) error {
	p, n, err := s.dealingStart(ctx, userID, to)
	if err != nil {
		return err
	}
	now := s.now()
	upkeep := s.ladder.UpkeepFor(n.KeptHomes)
	given, err := s.store.AidOn(ctx, n.UserID, now)
	if err != nil {
		return err
	}
	if why := aidRefusal(n, p.fund, upkeep, given); why != "" {
		return refuse(why)
	}
	if err := s.claim(ctx, userID, n.UserID, "aid"); err != nil {
		return err
	}
	points, err := s.store.AddAid(ctx, n.UserID, now, aidPoints(days, p.fund, upkeep, given), aidLimitOfUpkeep*upkeep)
	if err != nil {
		return err
	}
	if points <= 0 {
		return refuse("full")
	}
	if err := s.store.AddSpend(ctx, userID, now, "aid", points); err != nil {
		return err
	}
	sent := math.Round(points/upkeep*100) / 100
	_ = s.store.AppendEvents(ctx, userID, []Event{{At: now, Kind: "aidSent", Data: eventData(map[string]any{"kind": "aidSent", "to": n.Name, "toId": n.PublicID, "points": points, "days": sent, "chosen": true})}})
	_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "aidReceived", Data: eventData(map[string]any{"kind": "aidReceived", "from": p.me.Name, "fromId": p.me.PublicID, "points": points, "days": sent, "chosen": true})}})
	if err := s.bump(ctx, p.me, n, aidGain, "aid"); err != nil {
		return err
	}
	// The neighbour's granary changed: its town is looked at again on the next tick.
	s.Kick()
	return nil
}

// SendGift sends a neighbour some of a good, from the customer's town's store.
func (s *Service) SendGift(ctx context.Context, userID int64, to string, gift GoodAmount) error {
	p, n, err := s.dealingStart(ctx, userID, to)
	if err != nil {
		return err
	}
	if why := amountRefusal(gift, giftMost, p.stock(gift.Good)); why != "" {
		return refuse(why)
	}
	if err := s.claim(ctx, userID, n.UserID, "trade"); err != nil {
		return err
	}
	if err := s.store.AddGoods(ctx, userID, map[string]int{gift.Good: -gift.Amount}); err != nil {
		return err
	}
	if err := s.store.AddGoods(ctx, n.UserID, map[string]int{gift.Good: gift.Amount}); err != nil {
		return err
	}
	now := s.now()
	_ = s.store.AppendEvents(ctx, userID, []Event{{At: now, Kind: "tradeSent", Data: eventData(map[string]any{"kind": "tradeSent", "to": n.Name, "toId": n.PublicID, "good": gift.Good, "amount": gift.Amount, "chosen": true})}})
	_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "tradeReceived", Data: eventData(map[string]any{"kind": "tradeReceived", "from": p.me.Name, "fromId": p.me.PublicID, "good": gift.Good, "amount": gift.Amount, "chosen": true})}})
	if err := s.bump(ctx, p.me, n, giftGain, "gift"); err != nil {
		return err
	}
	s.Kick()
	return nil
}

// OfferBarter offers a neighbour a two-way trade: `give` of the customer's goods for `want` of theirs.
// Nothing moves until the neighbour's customer accepts it.
func (s *Service) OfferBarter(ctx context.Context, userID int64, to string, give, want GoodAmount) (OfferView, error) {
	p, n, err := s.dealingStart(ctx, userID, to)
	if err != nil {
		return OfferView{}, err
	}
	if why := offerRefusal(give, want, p.stock(give.Good)); why != "" {
		return OfferView{}, refuse(why)
	}
	if err := s.claim(ctx, userID, n.UserID, "offer"); err != nil {
		return OfferView{}, err
	}
	_ = s.store.PruneOffers(ctx)
	id, err := newOfferID()
	if err != nil {
		return OfferView{}, err
	}
	now := s.now()
	until := now.Add(offerLife)
	made := offerData{Kind: "offerMade", Offer: id, With: n.Name, WithID: n.PublicID, Give: give, Want: want, Until: until}
	received := offerData{Kind: "offerReceived", Offer: id, With: p.me.Name, WithID: p.me.PublicID, Give: give, Want: want, Until: until}
	madeJSON, _ := json.Marshal(made)
	receivedJSON, _ := json.Marshal(received)
	if err := s.store.AppendEvents(ctx, userID, []Event{{At: now, Kind: "offerMade", Data: madeJSON}}); err != nil {
		return OfferView{}, err
	}
	if err := s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "offerReceived", Data: receivedJSON}}); err != nil {
		return OfferView{}, err
	}
	return OfferView{ID: id, With: n.Name, WithID: n.PublicID, Give: give, Want: want, At: now, Until: until}, nil
}

// AnswerOffer settles an open barter: the town offered it accepts or declines it; the town that made it
// may withdraw it. The first answer settles it; an accepted barter changes hands at both towns' next
// engine calls, and warms the relation as the officials' trades do.
func (s *Service) AnswerOffer(ctx context.Context, userID int64, offer, answer string) error {
	if !validOfferID(offer) {
		return refuse("noOffer")
	}
	kind := "offerReceived"
	if answer == "withdraw" {
		kind = "offerMade"
	} else if answer != "accept" && answer != "decline" {
		return refuse("noOffer")
	}
	if !s.Enabled() {
		return refuse("notFounded")
	}
	e, err := s.store.Offer(ctx, userID, kind, offer)
	if err != nil {
		return err
	}
	if e == nil {
		return refuse("noOffer")
	}
	var d offerData
	if err := json.Unmarshal(e.Data, &d); err != nil {
		return refuse("noOffer")
	}
	now := s.now()
	if !now.Before(d.Until) {
		return refuse("expired")
	}
	// Accepting needs the towns to be neighbours still; declining or withdrawing settles it whatever.
	p, err := s.place(ctx, userID)
	if err != nil {
		return err
	}
	if p == nil {
		return refuse("notFounded")
	}
	other, ok := p.neighbour(d.WithID)
	if !ok && answer == "accept" {
		return refuse("notNeighbour")
	}
	if !ok {
		for _, t := range p.all {
			if t.PublicID == d.WithID {
				other, ok = t, true
			}
		}
		if !ok {
			return refuse("notNeighbour")
		}
	}
	// The offering town and the offered one, whoever answers.
	from, to := other, p.me
	if answer == "withdraw" {
		from, to = p.me, other
	}
	if answer == "accept" {
		// Both must still have their side: the offering town what it gives, this one what it is asked for.
		fromRow, err := s.store.Town(ctx, from.UserID)
		if err != nil {
			return err
		}
		if fromRow == nil || available(from.Summary.Stock, fromRow.PendingGoods, d.Give.Good) < d.Give.Amount {
			return refuse("theyLack")
		}
		if p.stock(d.Want.Good) < d.Want.Amount {
			return refuse("noGoods")
		}
	}
	settled, err := s.store.ClaimOffer(ctx, from.UserID, to.UserID, offer)
	if err != nil {
		return err
	}
	if !settled {
		return refuse("settled")
	}
	switch answer {
	case "accept":
		if err := s.store.AddGoods(ctx, from.UserID, map[string]int{d.Give.Good: -d.Give.Amount, d.Want.Good: d.Want.Amount}); err != nil {
			return err
		}
		if err := s.store.AddGoods(ctx, to.UserID, map[string]int{d.Give.Good: d.Give.Amount, d.Want.Good: -d.Want.Amount}); err != nil {
			return err
		}
		_ = s.store.AppendEvents(ctx, from.UserID, []Event{{At: now, Kind: "barter", Data: eventData(map[string]any{"kind": "barter", "with": to.Name, "withId": to.PublicID, "initiator": true, "chosen": true, "offer": offer,
			"gave": map[string]any{"good": d.Give.Good, "amount": d.Give.Amount}, "got": map[string]any{"good": d.Want.Good, "amount": d.Want.Amount}})}})
		_ = s.store.AppendEvents(ctx, to.UserID, []Event{{At: now, Kind: "barter", Data: eventData(map[string]any{"kind": "barter", "with": from.Name, "withId": from.PublicID, "initiator": false, "chosen": true, "offer": offer,
			"gave": map[string]any{"good": d.Want.Good, "amount": d.Want.Amount}, "got": map[string]any{"good": d.Give.Good, "amount": d.Give.Amount}})}})
		if err := s.bump(ctx, from, to, barterGain, "barter"); err != nil {
			return err
		}
		s.Kick()
	case "decline":
		_ = s.store.AppendEvents(ctx, from.UserID, []Event{{At: now, Kind: "offerDeclined", Data: eventData(map[string]any{"kind": "offerDeclined", "offer": offer, "with": to.Name, "withId": to.PublicID})}})
	case "withdraw":
		_ = s.store.AppendEvents(ctx, to.UserID, []Event{{At: now, Kind: "offerWithdrawn", Data: eventData(map[string]any{"kind": "offerWithdrawn", "offer": offer, "with": from.Name, "withId": from.PublicID})}})
	}
	return nil
}
