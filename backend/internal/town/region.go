package town

import (
	"context"
	"encoding/json"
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
func placeTowns(towns []RegionTown) map[int64][2]int {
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
			if !taken[cell] {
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
	for id, cell := range placeTowns(towns) {
		if err := s.store.Place(ctx, id, cell[0], cell[1]); err != nil {
			return err
		}
	}
	if towns, err = s.store.RegionTowns(ctx); err != nil {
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
	// bump changes a pair's relation, and tells both towns when its level changes.
	bump := func(a, b RegionTown, change float64, reason string) error {
		lo, hi := pairOf(a.UserID, b.UserID)
		r := relationOf(a.UserID, b.UserID)
		was := relationLevel(r.Score)
		r.Score = math.Max(-100, math.Min(100, r.Score+change))
		if change > 0 {
			r.Deals++
		}
		relations[[2]int64{lo, hi}] = r
		if err := s.store.SetRelation(ctx, a.UserID, b.UserID, r); err != nil {
			return err
		}
		level := relationLevel(r.Score)
		if level == was {
			return nil
		}
		score := math.Round(r.Score)
		_ = s.store.AppendEvents(ctx, a.UserID, []Event{{At: now, Kind: "relationChanged", Data: eventData(map[string]any{"kind": "relationChanged", "with": b.Name, "withId": b.PublicID, "level": level, "was": was, "score": score, "reason": reason})}})
		_ = s.store.AppendEvents(ctx, b.UserID, []Event{{At: now, Kind: "relationChanged", Data: eventData(map[string]any{"kind": "relationChanged", "with": a.Name, "withId": a.PublicID, "level": level, "was": was, "score": score, "reason": reason})}})
		return nil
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
			// Grain for a hungry neighbour, from an official who gives (or a friend).
			if starvingCondition(n.Condition) && helpingCondition(t.Condition) {
				upkeep := s.ladder.UpkeepFor(n.KeptHomes)
				if upkeep <= 0 {
					continue
				}
				due, err := s.store.LinkDue(ctx, t.UserID, n.UserID, "aid", interactEvery)
				if err != nil {
					return err
				}
				if !due {
					continue
				}
				sender, err := s.state(ctx, t.UserID)
				if err != nil {
					return err
				}
				if sender == nil || sender.up.Purse <= 1e-4 {
					continue
				}
				if ot.Generosity < 0.3 && rel.Score < 50 {
					// A neighbour in need, left without help.
					if err := bump(t, n, -snubLoss, "snub"); err != nil {
						return err
					}
					continue
				}
				share := aidShareOfUpkeep * (0.5 + ot.Generosity) * (1 + math.Max(0, rel.Score)/100)
				points, err := s.store.AddAid(ctx, n.UserID, now, math.Min(share*upkeep, sender.up.Purse), aidLimitOfUpkeep*upkeep)
				if err != nil {
					return err
				}
				if points > 0 {
					if err := s.store.AddSpend(ctx, t.UserID, now, "aid", points); err != nil {
						return err
					}
					// Also as days of the receiver's food, which reads better than a few hundredths of a point.
					days := math.Round(points/upkeep*100) / 100
					_ = s.store.AppendEvents(ctx, t.UserID, []Event{{At: now, Kind: "aidSent", Data: eventData(map[string]any{"kind": "aidSent", "to": n.Name, "toId": n.PublicID, "points": points, "days": days})}})
					_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "aidReceived", Data: eventData(map[string]any{"kind": "aidReceived", "from": t.Name, "fromId": t.PublicID, "points": points, "days": days})}})
					if err := bump(t, n, aidGain, "aid"); err != nil {
						return err
					}
				}
				continue
			}
			if !helpingCondition(t.Condition) {
				continue
			}
			// Building materials for a neighbour a disaster hurt in the last two days.
			if n.DisasterAt.Valid && now.Sub(n.DisasterAt.Time) <= reliefWindow {
				good := ""
				for _, g := range []string{"planks", "stone"} {
					if good == "" && t.Summary.Stock[g] >= reliefStock {
						good = g
					}
				}
				if good != "" {
					due, err := s.store.LinkDue(ctx, t.UserID, n.UserID, "relief", interactEvery)
					if err != nil {
						return err
					}
					if due {
						if ot.Generosity < 0.25 && rel.Score < 20 {
							if err := bump(t, n, -snubLoss, "snub"); err != nil {
								return err
							}
						} else {
							amount := int(math.Round(4 + 8*ot.Generosity))
							if err := s.store.AddGoods(ctx, t.UserID, map[string]int{good: -amount}); err != nil {
								return err
							}
							if err := s.store.AddGoods(ctx, n.UserID, map[string]int{good: amount}); err != nil {
								return err
							}
							_ = s.store.AppendEvents(ctx, t.UserID, []Event{{At: now, Kind: "reliefSent", Data: eventData(map[string]any{"kind": "reliefSent", "to": n.Name, "toId": n.PublicID, "good": good, "amount": amount})}})
							_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "reliefReceived", Data: eventData(map[string]any{"kind": "reliefReceived", "from": t.Name, "fromId": t.PublicID, "good": good, "amount": amount})}})
							if err := bump(t, n, reliefGain, "relief"); err != nil {
								return err
							}
						}
					}
				}
			}
			if !helpingCondition(n.Condition) {
				continue
			}
			// Two-way trade: what each has too much of for what each is short of. The shrewder
			// official gets a little more; a lopsided bargain warms the relation less.
			if gave, got, ok := barterFor(t.Summary, n.Summary); ok {
				lo, hi := pairOf(t.UserID, n.UserID)
				due, err := s.store.LinkDue(ctx, lo, hi, "barter", interactEvery)
				if err != nil {
					return err
				}
				if !due {
					continue
				}
				tilt := math.Round(5 * (ot.Shrewdness - officials[n.UserID].Shrewdness))
				gets := int(math.Max(6, math.Min(14, tradeAmount+tilt)))
				if err := s.store.AddGoods(ctx, t.UserID, map[string]int{gave: -tradeAmount, got: gets}); err != nil {
					return err
				}
				if err := s.store.AddGoods(ctx, n.UserID, map[string]int{gave: tradeAmount, got: -gets}); err != nil {
					return err
				}
				_ = s.store.AppendEvents(ctx, t.UserID, []Event{{At: now, Kind: "barter", Data: eventData(map[string]any{"kind": "barter", "with": n.Name, "withId": n.PublicID, "initiator": true,
					"gave": map[string]any{"good": gave, "amount": tradeAmount}, "got": map[string]any{"good": got, "amount": gets}})}})
				_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "barter", Data: eventData(map[string]any{"kind": "barter", "with": t.Name, "withId": t.PublicID, "initiator": false,
					"gave": map[string]any{"good": got, "amount": gets}, "got": map[string]any{"good": gave, "amount": tradeAmount}})}})
				if err := bump(t, n, math.Max(1, barterGain-0.5*math.Abs(tilt)), "barter"); err != nil {
					return err
				}
				continue
			}
			// A gift of what piles up, from an official who gives (or a friend).
			good, ok := tradeFor(t.Summary, n.Summary)
			if !ok || (ot.Generosity < 0.45 && rel.Score < 50) {
				continue
			}
			due, err := s.store.LinkDue(ctx, t.UserID, n.UserID, "trade", interactEvery)
			if err != nil {
				return err
			}
			if !due {
				continue
			}
			amount := int(math.Round(tradeAmount * (0.5 + ot.Generosity)))
			if err := s.store.AddGoods(ctx, t.UserID, map[string]int{good: -amount}); err != nil {
				return err
			}
			if err := s.store.AddGoods(ctx, n.UserID, map[string]int{good: amount}); err != nil {
				return err
			}
			_ = s.store.AppendEvents(ctx, t.UserID, []Event{{At: now, Kind: "tradeSent", Data: eventData(map[string]any{"kind": "tradeSent", "to": n.Name, "toId": n.PublicID, "good": good, "amount": amount})}})
			_ = s.store.AppendEvents(ctx, n.UserID, []Event{{At: now, Kind: "tradeReceived", Data: eventData(map[string]any{"kind": "tradeReceived", "from": t.Name, "fromId": t.PublicID, "good": good, "amount": amount})}})
			if err := bump(t, n, giftGain, "gift"); err != nil {
				return err
			}
		}
	}
	return nil
}
