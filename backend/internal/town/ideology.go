package town

// 事件 between towns (stage 5, engine ag-town-21; town/src/events.ts). Each town's campaign state lives in its save and
// summary (热度, fervour 0–100; 派性, alignment −100 保守 … +100 造反). The region carries it between neighbours:
//
//   - Influence: a town is pulled toward the mean 派性 and 热度 of the towns it is linked with (its nearest
//     neighbours, friends counting more), handed to its next engine call.
//   - Relations gain an ideological term, once a day a pair: shared alignment in a hot campaign draws two towns
//     together; alignments far apart push them apart, the harder the hotter both run.
//   - 断交: a strained pair on opposite sides of a hot campaign stops dealing (no aid, gifts, barter or relief, the
//     officials' or the customers').
//   - 武斗: a hostile pair (badly strained, both hot, alignments far apart) may clash on a day; both towns take a raid,
//     each as hard as the other side runs hot. The engine settles it as fighting (damage, works stopped, injuries,
//     sometimes deaths), answered by the official or, when the player holds 事件, by the player.
//
// Nothing here touches 工分, balances or the usage ledger. All of it is drawn from the day and the pair, like the
// weather, so the same pair on the same day always gets the same answer.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"time"
)

// purposeRaid numbers raids among the engine's chances (chance.ts).
const purposeRaid = 11

const (
	// severThreshold and hostileThreshold are the relation scores below which a pair on opposite sides of a hot
	// campaign stops dealing, and may clash.
	severThreshold   = -50.0
	hostileThreshold = -65.0
	// severFervour and hostileFervour are how hot both towns must run.
	severFervour   = 40.0
	hostileFervour = 55.0
	// hostileDistance is how far apart their alignments must be to clash.
	hostileDistance = 60.0
	// raidOdds is a hostile pair's chance of a clash on a day, at the hottest.
	raidOdds = 0.12
	// ideologyDriftMost is the most an ideological day moves a relation either way.
	ideologyDriftMost = 3.0
)

// IdeologyView is the part of a town's campaign state the region reads (its summary's `ideology`).
type IdeologyView struct {
	Fervour   float64 `json:"fervour"`
	Alignment float64 `json:"alignment"`
	// Today are the day's events (their kinds, and whether one waits for the player's answer).
	Today []struct {
		Kind    string `json:"kind"`
		Pending bool   `json:"pending,omitempty"`
	} `json:"today"`
	Detained int `json:"detained"`
	Losses   struct {
		Deaths   int `json:"deaths"`
		Detained int `json:"detained"`
		Injured  int `json:"injured"`
		Left     int `json:"left"`
	} `json:"losses"`
	// Raided are the raids the town has been handed, that day or the next (their ids): taken in once, or noted where
	// they could do nothing. A raid of the stored inputs not listed here is owed (raidsOwed).
	Raided []string `json:"raided,omitempty"`
}

// Influence is the pull of a town's linked towns: their mean alignment and fervour, and how many there are.
type Influence struct {
	Alignment float64 `json:"alignment"`
	Fervour   float64 `json:"fervour"`
	Links     int     `json:"links"`
}

// Raid is 武斗 reaching a town from a hostile one: its id (the day and the other town), how hard (0–1), and the day
// of the clash (inputs written without it hold raids of their own day).
type Raid struct {
	ID       string  `json:"id"`
	Severity float64 `json:"severity"`
	Day      int64   `json:"day,omitempty"`
}

// IdeologyInputs is what the region hands a town for its next engine call (towns.ideology_inputs).
type IdeologyInputs struct {
	Day       int64      `json:"day"`
	Influence *Influence `json:"influence,omitempty"`
	Raids     []Raid     `json:"raids,omitempty"`
}

// eventOrder ranks the day's events for a map's mark: the gravest first (a town shows at most three).
var eventOrder = map[string]int{"fighting": 0, "seizure": 1, "struggle": 2, "rally": 3, "parade": 4, "team": 5, "posters": 6, "fourOlds": 7, "exchange": 8, "sentDown": 9, "dazhai": 10}

// eventsOf are the kinds of a town's events today, gravest first (at most three), for the maps: public news of the
// county, never who is named or what it cost.
func eventsOf(s Summary) []string {
	if s.Ideology == nil {
		return nil
	}
	seen := map[string]bool{}
	var out []string
	for _, e := range s.Ideology.Today {
		if _, ok := eventOrder[e.Kind]; ok && !seen[e.Kind] {
			seen[e.Kind] = true
			out = append(out, e.Kind)
		}
	}
	sort.Slice(out, func(i, j int) bool { return eventOrder[out[i]] < eventOrder[out[j]] })
	if len(out) > 3 {
		out = out[:3]
	}
	return out
}

// leaning is a town's 热度 and 派性, when its summary has them (engine ag-town-21 on).
func leaning(s Summary) (fervour, alignment float64, ok bool) {
	if s.Ideology == nil {
		return 0, 0, false
	}
	return s.Ideology.Fervour, s.Ideology.Alignment, true
}

// severed says whether two towns have broken off dealings: strained, on opposite sides, both running hot.
func severed(score float64, a, b Summary) bool {
	fa, aa, okA := leaning(a)
	fb, ab, okB := leaning(b)
	return okA && okB && score < severThreshold && fa >= severFervour && fb >= severFervour && aa*ab < 0
}

// hostile says whether two towns may clash: badly strained, both hot, their alignments far apart.
func hostile(score float64, a, b Summary) bool {
	fa, aa, okA := leaning(a)
	fb, ab, okB := leaning(b)
	return okA && okB && score < hostileThreshold && fa >= hostileFervour && fb >= hostileFervour && math.Abs(aa-ab) >= hostileDistance
}

// ideologyDrift is a day's ideological change to a pair's relation: alignments close together draw two towns
// together, far apart push them apart, by how hot both run (at most ideologyDriftMost either way).
func ideologyDrift(a, b Summary) float64 {
	fa, aa, okA := leaning(a)
	fb, ab, okB := leaning(b)
	if !okA || !okB {
		return 0
	}
	heat := (fa + fb) / 200
	closeness := 1 - math.Abs(aa-ab)/50
	return math.Max(-ideologyDriftMost, math.Min(ideologyDriftMost, ideologyDriftMost*heat*closeness))
}

// raidsOn are a hostile pair's raids on a day, if they clash: each side's, as hard as the other runs hot.
func raidsOn(day int64, a, b RegionTown) (Raid, Raid, bool) {
	fa, _, _ := leaning(a.Summary)
	fb, _, _ := leaning(b.Summary)
	lo, hi := pairOf(a.UserID, b.UserID)
	if chance(purposeRaid, day, lo, hi) >= raidOdds*(fa+fb)/200 {
		return Raid{}, Raid{}, false
	}
	return Raid{ID: fmt.Sprintf("%d:%s", day, b.PublicID), Severity: round2(0.3 + 0.5*fb/100), Day: day},
		Raid{ID: fmt.Sprintf("%d:%s", day, a.PublicID), Severity: round2(0.3 + 0.5*fa/100), Day: day}, true
}

// influenceOf is the pull of a town's linked towns on it (friends count more; strained ones little).
func influenceOf(ns []RegionTown, relation func(n RegionTown) Relation) *Influence {
	var sumA, sumF, weight float64
	links := 0
	for _, n := range ns {
		f, a, ok := leaning(n.Summary)
		if !ok || !n.Founded {
			continue
		}
		w := 1 + math.Max(-0.8, relation(n).Score/50)
		sumA += a * w
		sumF += f * w
		weight += w
		links++
	}
	if links == 0 || weight <= 0 {
		return nil
	}
	return &Influence{Alignment: round2(sumA / weight), Fervour: round2(sumF / weight), Links: links}
}

// ideologyRegion hands every founded town its influence and today's raids, and moves each linked pair's relation by
// its ideological day (once a day a pair). Called from the region tick.
func (s *Service) ideologyRegion(ctx context.Context, towns []RegionTown, neighbours map[int64][]RegionTown, relationOf func(a, b int64) Relation, now time.Time) error {
	today := dayNumber(now)
	raids := map[int64][]Raid{}
	seen := map[[2]int64]bool{}
	byID := map[int64]RegionTown{}
	for _, t := range towns {
		byID[t.UserID] = t
	}
	for _, t := range towns {
		if !t.Founded {
			continue
		}
		for _, n := range neighbours[t.UserID] {
			lo, hi := pairOf(t.UserID, n.UserID)
			if !n.Founded || seen[[2]int64{lo, hi}] {
				continue
			}
			seen[[2]int64{lo, hi}] = true
			a, b := byID[lo], byID[hi]
			rel := relationOf(lo, hi)
			if hostile(rel.Score, a.Summary, b.Summary) {
				if ra, rb, ok := raidsOn(today, a, b); ok {
					raids[a.UserID] = append(raids[a.UserID], ra)
					raids[b.UserID] = append(raids[b.UserID], rb)
				}
			}
			if change := ideologyDrift(a.Summary, b.Summary); math.Abs(change) >= 0.1 {
				if err := s.ideologyTurn(ctx, a, b, change, now); err != nil {
					return err
				}
			}
		}
	}
	for _, t := range towns {
		if !t.Founded {
			continue
		}
		in := IdeologyInputs{Day: today, Influence: influenceOf(neighbours[t.UserID], func(n RegionTown) Relation { return relationOf(t.UserID, n.UserID) }), Raids: raids[t.UserID]}
		if err := s.store.SetIdeologyInputs(ctx, t.UserID, in); err != nil {
			return err
		}
	}
	return nil
}

// ideologyTurn moves a pair's relation by its ideological day, once a day (a relation that changes level is
// written in both towns' journals, its reason "ideology").
func (s *Service) ideologyTurn(ctx context.Context, a, b RegionTown, change float64, now time.Time) error {
	_, err := s.store.transferRequest(ctx, a.UserID, systemRequestKey("ideology", a.UserID, b.UserID, now),
		transferCommand{Action: "ideology", To: b.PublicID, Chosen: false}, func(tx *sql.Tx) (any, string, error) {
			towns, err := lockTransferTowns(ctx, tx, a.UserID, b.UserID)
			if err != nil {
				return nil, "", err
			}
			if err := claimTransferTurn(ctx, tx, a.UserID, b.UserID, "ideology", now); err != nil {
				return nil, "", err
			}
			if err := bumpTransferRelation(ctx, tx, towns[a.UserID], towns[b.UserID], change, "ideology", now); err != nil {
				return nil, "", err
			}
			return struct{}{}, "", nil
		})
	var refused *DealingError
	if errors.As(err, &refused) {
		return nil
	}
	return err
}

// SetIdeologyInputs stores what the region hands a town for its next call, when it changed. A raid of the stored
// inputs the town has not been handed yet stays in them (carryRaids); the town's row is locked meanwhile, so the
// summary read is the one the town's last advance committed.
func (s Store) SetIdeologyInputs(ctx context.Context, userID int64, in IdeologyInputs) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var stored, summary []byte
	err = tx.QueryRowContext(ctx, `SELECT ideology_inputs, summary FROM towns WHERE user_id=$1 FOR UPDATE`, userID).Scan(&stored, &summary)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var sum Summary
	_ = json.Unmarshal(summary, &sum)
	body, err := json.Marshal(carryRaids(in, stored, sum))
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE towns SET ideology_inputs=$2 WHERE user_id=$1 AND ideology_inputs IS DISTINCT FROM $2::jsonb`, userID, string(body)); err != nil {
		return err
	}
	return tx.Commit()
}

// raidNamed says whether a raid's id is one the engine keeps (1 to 80 characters; the region's are ASCII): a raid with
// any other is never taken in, so never waited for either.
func raidNamed(id string) bool { return len(id) > 0 && len(id) <= 80 }

// raidsLive are the raids of a town's inputs that may still reach it on a day: that day's, and the day before's (a
// raid written just before midnight reaches the town after it), each with its day.
func raidsLive(in IdeologyInputs, today int64) []Raid {
	var out []Raid
	for _, r := range in.Raids {
		if r.Day == 0 {
			r.Day = in.Day
		}
		if raidNamed(r.ID) && r.Day >= today-1 && r.Day <= today {
			out = append(out, r)
		}
	}
	return out
}

// handedRaids are the raids a town's summary says it has been handed, that day or the next.
func handedRaids(s Summary) map[string]bool {
	out := map[string]bool{}
	if s.Ideology != nil {
		for _, id := range s.Ideology.Raided {
			out[id] = true
		}
	}
	return out
}

// carryRaids are a town's new inputs with the raids of its stored ones it has not been handed yet, of the day or the
// day before: a raid the region wrote late in a day, or that a later tick no longer draws, still reaches the town,
// once (the engine keeps each raid's id, town/src/events.ts).
func carryRaids(in IdeologyInputs, stored json.RawMessage, s Summary) IdeologyInputs {
	raids := make([]Raid, 0, len(in.Raids))
	have := map[string]bool{}
	for _, r := range in.Raids {
		if r.Day == 0 {
			r.Day = in.Day
		}
		raids = append(raids, r)
		have[r.ID] = true
	}
	var was IdeologyInputs
	if len(stored) > 0 && json.Unmarshal(stored, &was) == nil {
		handed := handedRaids(s)
		for _, r := range raidsLive(was, in.Day) {
			if !handed[r.ID] && !have[r.ID] {
				raids = append(raids, r)
				have[r.ID] = true
			}
		}
	}
	in.Raids = raids
	if len(in.Raids) == 0 {
		in.Raids = nil
	}
	return in
}

// ideologyInputs are a town's stored inputs for its engine call today: the influence always, and the raids of today
// and yesterday (the engine takes each once).
func ideologyInputs(raw json.RawMessage, today int64) (*Influence, []Raid) {
	if len(raw) == 0 {
		return nil, nil
	}
	var in IdeologyInputs
	if json.Unmarshal(raw, &in) != nil {
		return nil, nil
	}
	return in.Influence, raidsLive(in, today)
}

// raidsOwed says whether a town's stored inputs hold a raid of today or yesterday that the town has not been handed
// (its summary lists those it has): it goes to the engine on the next tick, not after its hour.
func raidsOwed(raw json.RawMessage, s Summary, today int64) bool {
	if len(raw) == 0 {
		return false
	}
	var in IdeologyInputs
	if json.Unmarshal(raw, &in) != nil {
		return false
	}
	handed := handedRaids(s)
	for _, r := range raidsLive(in, today) {
		if !handed[r.ID] {
			return true
		}
	}
	return false
}

// raidsOwedSQL is raidsOwed for the town t in Store.Candidates, today's day number the parameter named.
func raidsOwedSQL(today string) string {
	return `EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.ideology_inputs->'raids') = 'array' THEN t.ideology_inputs->'raids' ELSE '[]'::jsonb END) r
			WHERE jsonb_typeof(r->'id') = 'string' AND length(r->>'id') BETWEEN 1 AND 80
				AND COALESCE(CASE WHEN jsonb_typeof(r->'day') = 'number' THEN NULLIF((r->>'day')::numeric, 0) END,
					CASE WHEN jsonb_typeof(t.ideology_inputs->'day') = 'number' THEN (t.ideology_inputs->>'day')::numeric END) BETWEEN ` + today + `::bigint - 1 AND ` + today + `::bigint
				AND NOT COALESCE(t.summary->'ideology'->'raided', '[]'::jsonb) @> jsonb_build_array(r->'id'))`
}
