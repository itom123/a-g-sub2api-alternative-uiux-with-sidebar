package town

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"sort"
	"time"
)

// The region (县域) every customer's town shares: a square map, each town on its own cell, each
// with its nearest neighbours. Officials deal with their neighbours on their own, once a day per
// pair at most, each after its temperament (see weather.go): grain for a neighbour that has gone
// hungry, building materials for one a disaster has hurt, two-way trade (互换) between thriving
// towns, and gifts of what piles up. Customers see only generated names, tiers and conditions;
// never who anyone is.
//
// Grain goes into the neighbour's granary as points: a quarter of a day of its upkeep from each
// neighbour that sends (more from a generous official or a friend), and no more than half a day's
// in all on any day, so help slows a town's decline but never stands in for its customer. The
// sender's public fund (公积金) pays for it, point for point; a town with nothing in its fund sends
// nothing.
//
// How two towns get on (their relation, -100 to 100) rises with every dealing and falls when a
// neighbour in need is left without help; without dealings it drifts back toward nothing. Its
// level (strained, distant, acquainted, friendly, twinned) is what the page shows.
const (
	RegionSize       = 48
	neighbourCount   = 3
	aidShareOfUpkeep = 0.25
	aidLimitOfUpkeep = 0.5
	tradeAmount      = 10
	tradeSurplus     = 60
	tradeShortage    = 15
	interactEvery    = 20 * time.Hour
	// Help after a disaster: within two days of it, a few planks or stones from a neighbour's store.
	reliefWindow = 48 * time.Hour
	reliefStock  = 20
	// Relation changes: per dealing, per snub, and the drift back toward nothing each week.
	barterGain        = 4.0
	giftGain          = 6.0
	aidGain           = 5.0
	reliefGain        = 8.0
	snubLoss          = 3.0
	relationDriftWeek = 2.0
)

// relationLevel names a relation.
func relationLevel(score float64) string {
	switch {
	case score < -20:
		return "strained"
	case score < 20:
		return "distant"
	case score < 50:
		return "acquainted"
	case score < 80:
		return "friendly"
	default:
		return "twinned"
	}
}

// drifted is a relation as it stands now, after drifting toward nothing since it last changed.
func drifted(r Relation, now time.Time) Relation {
	if r.UpdatedAt.IsZero() {
		return Relation{UpdatedAt: now}
	}
	drift := relationDriftWeek * now.Sub(r.UpdatedAt).Hours() / (7 * 24)
	if drift > 0 {
		if r.Score > 0 {
			r.Score = math.Max(0, r.Score-drift)
		} else {
			r.Score = math.Min(0, r.Score+drift)
		}
	}
	r.UpdatedAt = now
	return r
}

// Starving towns can be helped; thriving or recovering towns can help and trade.
func starvingCondition(c string) bool {
	return c == "hungry" || c == "famine" || c == "ruined"
}

func helpingCondition(c string) bool { return c == "thriving" || c == "recovering" }

// placeTowns gives every town without a cell one, deterministically from its seed: the first free
// cell scanning from the seed's own. Towns keep their cells for life.
func placeTowns(towns []RegionTown, allowed ...func(int, int) bool) map[int64][2]int {
	taken := map[[2]int]bool{}
	for _, t := range towns {
		if t.X.Valid && t.Y.Valid {
			taken[[2]int{int(t.X.Int64), int(t.Y.Int64)}] = true
		}
	}
	placed := map[int64][2]int{}
	order := append([]RegionTown(nil), towns...)
	sort.Slice(order, func(i, j int) bool { return order[i].UserID < order[j].UserID })
	for _, t := range order {
		if t.X.Valid && t.Y.Valid {
			continue
		}
		start := int(t.Seed % (RegionSize * RegionSize))
		for i := 0; i < RegionSize*RegionSize; i++ {
			n := (start + i*7919) % (RegionSize * RegionSize)
			cell := [2]int{n % RegionSize, n / RegionSize}
			if !taken[cell] && (len(allowed) == 0 || allowed[0](cell[0], cell[1])) {
				taken[cell] = true
				placed[t.UserID] = cell
				break
			}
		}
	}
	return placed
}

// neighboursOf are each town's nearest towns on the map (ties by public id, so stable).
func neighboursOf(towns []RegionTown) map[int64][]RegionTown {
	out := map[int64][]RegionTown{}
	for _, a := range towns {
		if !a.X.Valid {
			continue
		}
		others := make([]RegionTown, 0, len(towns))
		for _, b := range towns {
			if b.UserID != a.UserID && b.X.Valid {
				others = append(others, b)
			}
		}
		dist := func(b RegionTown) float64 {
			return math.Hypot(float64(a.X.Int64-b.X.Int64), float64(a.Y.Int64-b.Y.Int64))
		}
		sort.Slice(others, func(i, j int) bool {
			di, dj := dist(others[i]), dist(others[j])
			if di != dj {
				return di < dj
			}
			return others[i].PublicID < others[j].PublicID
		})
		if len(others) > neighbourCount {
			others = others[:neighbourCount]
		}
		out[a.UserID] = others
	}
	return out
}

// tradeFor is the good a town has in surplus that its neighbour is short of (alphabetical first).
func tradeFor(from, to Summary) (string, bool) {
	goods := make([]string, 0, len(from.Stock))
	for g := range from.Stock {
		goods = append(goods, g)
	}
	sort.Strings(goods)
	for _, g := range goods {
		if from.Stock[g] >= tradeSurplus && to.Stock[g] <= tradeShortage {
			return g, true
		}
	}
	return "", false
}

// barterFor is a two-way trade: a good `from` has in surplus that `to` is short of, and one `to`
// has in surplus that `from` is short of (alphabetical first of each).
func barterFor(from, to Summary) (string, string, bool) {
	gave, ok := tradeFor(from, to)
	if !ok {
		return "", "", false
	}
	goods := make([]string, 0, len(to.Stock))
	for g := range to.Stock {
		goods = append(goods, g)
	}
	sort.Strings(goods)
	for _, g := range goods {
		if g != gave && to.Stock[g] >= tradeSurplus && from.Stock[g] <= tradeShortage {
			return gave, g, true
		}
	}
	return "", "", false
}

func eventData(v map[string]any) json.RawMessage {
	b, _ := json.Marshal(v)
	return b
}

// RegionTick places new towns and lets neighbours deal with each other.
func (s *Service) RegionTick(ctx context.Context) error {
	if !s.Enabled() {
		return nil
	}
	release, ok, err := s.store.TryLock(ctx)
	if err != nil || !ok {
		return err
	}
	defer release()
	towns, err := s.store.RegionTowns(ctx)
	if err != nil {
		return err
	}
	world, err := s.currentAtlas(ctx)
	if err != nil {
		return err
	}
	allowed := func(int, int) bool { return true }
	if world != nil {
		allowed = world.foundingAllowed()
	}
	for id, cell := range placeTowns(towns, allowed) {
		if err := s.store.Place(ctx, id, cell[0], cell[1]); err != nil {
			return err
		}
	}
	if towns, err = s.store.RegionTowns(ctx); err != nil {
		return err
	}
	world, err = s.ensureAtlas(ctx, towns)
	if err != nil {
		return err
	}
	if err := s.surveyAtlas(ctx, world, towns); err != nil {
		return err
	}
	now := s.now()
	today := s.today()
	neighbours := neighboursOf(towns)
	relations, err := s.store.Relations(ctx)
	if err != nil {
		return err
	}
	officials := map[int64]Temperament{}
	for _, t := range towns {
		officials[t.UserID], _ = s.ladder.Official(t.Seed, t.Tier, today)
	}
	relationOf := func(a, b int64) Relation {
		lo, hi := pairOf(a, b)
		return drifted(relations[[2]int64{lo, hi}], now)
	}
	// Stale policy proposals may be refused after a customer or another gateway acts. Only
	// unexpected storage failures abort this region tick; every accepted command settles atomically.
	attempt := func(err error) error {
		var refused *DealingError
		if errors.As(err, &refused) {
			return nil
		}
		return err
	}
	// 事件 between towns: each town's pull and today's raids for its next call, and the pairs' ideological day.
	if err := s.ideologyRegion(ctx, towns, neighbours, relationOf, now); err != nil {
		return err
	}
	for _, t := range towns {
		if !t.Founded {
			continue
		}
		ot := officials[t.UserID]
		for _, n := range neighbours[t.UserID] {
			if !n.Founded {
				continue
			}
			rel := relationOf(t.UserID, n.UserID)
			// 断交: towns on opposite sides of a hot campaign, badly strained, do not deal at all (ideology.go).
			if severed(rel.Score, t.Summary, n.Summary) {
				continue
			}
			if starvingCondition(n.Condition) && helpingCondition(t.Condition) {
				if s.ladder.UpkeepFor(n.KeptHomes) <= 0 {
					continue
				}
				if ot.Generosity < 0.3 && rel.Score < 50 {
					if err := attempt(s.snubNeighbour(ctx, t, n, "aid", now)); err != nil {
						return err
					}
				} else {
					share := aidShareOfUpkeep * (0.5 + ot.Generosity) * (1 + math.Max(0, rel.Score)/100)
					if err := attempt(s.transferAid(ctx, t.UserID, n.PublicID, share, systemRequestKey("aid", t.UserID, n.UserID, now), false)); err != nil {
						return err
					}
				}
				continue
			}
			if !helpingCondition(t.Condition) {
				continue
			}
			if n.DisasterAt.Valid && now.Sub(n.DisasterAt.Time) <= reliefWindow {
				good := ""
				for _, g := range []string{"planks", "stone"} {
					if good == "" && t.Summary.Stock[g] >= reliefStock {
						good = g
					}
				}
				if good != "" {
					if ot.Generosity < 0.25 && rel.Score < 20 {
						if err := attempt(s.snubNeighbour(ctx, t, n, "relief", now)); err != nil {
							return err
						}
					} else {
						amount := int(math.Round(4 + 8*ot.Generosity))
						if err := attempt(s.dispatchGoods(ctx, t.UserID, n.PublicID, GoodAmount{Good: good, Amount: amount}, GoodAmount{},
							systemRequestKey("relief", t.UserID, n.UserID, now), "relief", "relief", false, reliefGain)); err != nil {
							return err
						}
					}
				}
			}
			if !helpingCondition(n.Condition) {
				continue
			}
			if gave, got, ok := barterFor(t.Summary, n.Summary); ok {
				tilt := math.Round(5 * (ot.Shrewdness - officials[n.UserID].Shrewdness))
				gets := int(math.Max(6, math.Min(14, tradeAmount+tilt)))
				lo, hi := pairOf(t.UserID, n.UserID)
				if err := attempt(s.dispatchGoods(ctx, t.UserID, n.PublicID, GoodAmount{Good: gave, Amount: tradeAmount}, GoodAmount{Good: got, Amount: gets},
					systemRequestKey("barter", lo, hi, now), "barter", "barter", false, math.Max(1, barterGain-0.5*math.Abs(tilt)))); err != nil {
					return err
				}
				continue
			}
			good, ok := tradeFor(t.Summary, n.Summary)
			if !ok || (ot.Generosity < 0.45 && rel.Score < 50) {
				continue
			}
			amount := int(math.Round(tradeAmount * (0.5 + ot.Generosity)))
			if err := attempt(s.dispatchGoods(ctx, t.UserID, n.PublicID, GoodAmount{Good: good, Amount: amount}, GoodAmount{},
				systemRequestKey("gift", t.UserID, n.UserID, now), "gift", "trade", false, giftGain)); err != nil {
				return err
			}
		}
	}
	return nil
}
