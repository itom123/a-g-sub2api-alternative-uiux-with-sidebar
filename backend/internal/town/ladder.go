// Package town runs 用量小镇 (Usage Town): each customer's Inkline Town island, grown by using AG
// (points: see town/src/points.ts), kept in its own permanent ledger, and governed by an official
// who also deals with the neighbours. The simulation itself is the embedded TypeScript engine (see
// town/ and engine.go); this package keeps the ledger, decides when a town advances, runs the
// region, and serves the API. See docs/fork/USAGE-TOWN.md.
package town

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"time"
)

//go:embed engine/describe.json
var describeJSON []byte

// Words is a label in both languages the site speaks.
type Words struct {
	ZH string `json:"zh"`
	EN string `json:"en"`
}

// Tier is one rung of the ladder, as the engine defines it.
type Tier struct {
	Index      int        `json:"index"`
	From       float64    `json:"from"`
	Settlement Words      `json:"settlement"`
	Official   Words      `json:"official"`
	Seat       Words      `json:"seat"`
	Suffix     string     `json:"suffix"`
	Hall       int        `json:"hall"`
	Rank       int        `json:"rank"`
	Homes      [2]float64 `json:"homes"`
	Minutes    [2]float64 `json:"minutes"`
	// Households earned at the start and end of the tier, core and districts (片区) together (ag-town-18 on).
	Households [2]float64 `json:"households"`
}

// Ladder is the engine's description of itself: tiers, the town's unit (points), the law of
// upkeep, and samples of each.
type Ladder struct {
	EngineVersion     string          `json:"engineVersion"`
	SaveWriterVersion int             `json:"saveWriterVersion"`
	BudgetMinutes     float64         `json:"budgetMinutes"`
	MaxHomes          float64         `json:"maxHomes"`
	MaxHouseholds     float64         `json:"maxHouseholds"`
	MaxMinutes        float64         `json:"maxMinutes"`
	CoinsPerPoint     float64         `json:"coinsPerPoint"`
	Tiers             []Tier          `json:"tiers"`
	Points            PointsRule      `json:"points"`
	Upkeep            Upkeep          `json:"upkeep"`
	Engagement        EngagementRules `json:"engagement"`
	EngagementSamples []struct {
		Day    int64 `json:"day"`
		Ledger []struct {
			Day int64  `json:"day"`
			Use DayUse `json:"use"`
		} `json:"ledger"`
		Expected Engagement `json:"expected"`
	} `json:"engagementSamples"`
	Samples []struct {
		Points     float64 `json:"points"`
		Tier       int     `json:"tier"`
		Progress   float64 `json:"progress"`
		Minutes    float64 `json:"minutes"`
		Homes      float64 `json:"homes"`
		Households float64 `json:"households"`
	} `json:"samples"`
	PointSamples []struct {
		Name   string  `json:"name"`
		Use    DayUse  `json:"use"`
		Points float64 `json:"points"`
	} `json:"pointSamples"`
	// Stems are the engine's town-name stems, in index order.
	Stems         []string `json:"stems"`
	UpkeepSamples []struct {
		Homes        float64 `json:"homes"`
		Upkeep       float64 `json:"upkeep"`
		HalfLifeDays float64 `json:"halfLifeDays"`
		Cap          int     `json:"cap"`
	} `json:"upkeepSamples"`
	IncomeSamples []struct {
		Points float64 `json:"points"`
		Homes  float64 `json:"homes"`
	} `json:"incomeSamples"`
	ConditionSamples []struct {
		Started   bool    `json:"started"`
		Fed       bool    `json:"fed"`
		Rising    bool    `json:"rising"`
		Vitality  float64 `json:"vitality"`
		Kept      float64 `json:"kept"`
		Condition string  `json:"condition"`
	} `json:"conditionSamples"`
	LedgerSamples []LedgerSample `json:"ledgerSamples"`
	// Weather and Temperament are the engine's climate and officials (see weather.go).
	Weather       WeatherRules     `json:"weather"`
	Temperament   TemperamentRules `json:"temperament"`
	ChanceSamples []struct {
		Parts []float64 `json:"parts"`
		Value float64   `json:"value"`
	} `json:"chanceSamples"`
	WeatherSamples []struct {
		Day     int64   `json:"day"`
		Area    [2]int  `json:"area"`
		Weather Weather `json:"weather"`
	} `json:"weatherSamples"`
	DisasterSamples []struct {
		Seed   int64   `json:"seed"`
		Day    int64   `json:"day"`
		Area   [2]int  `json:"area"`
		Strike *Strike `json:"strike"`
	} `json:"disasterSamples"`
	TemperamentSamples []struct {
		Seed        int64  `json:"seed"`
		Tier        int    `json:"tier"`
		Day         int64  `json:"day"`
		Term        int64  `json:"term"`
		TermStart   int64  `json:"termStart"`
		Temperament string `json:"temperament"`
	} `json:"temperamentSamples"`
}

// PointsRule is the town's unit (town/src/points.ts): points a customer earns on each day of use,
// with a small presence grant plus linear weighted-token and spend rewards.
type PointsRule struct {
	ActiveDay     float64 `json:"activeDay"`
	Spend         float64 `json:"spend"`
	Work          float64 `json:"work"`
	ReferenceCNY  float64 `json:"referenceCny"`
	ReferenceWork float64 `json:"referenceWork"`
	Weights       struct {
		Input      float64 `json:"input"`
		Output     float64 `json:"output"`
		CacheWrite float64 `json:"cacheWrite"`
		CacheRead  float64 `json:"cacheRead"`
	} `json:"weights"`
	TypicalDay float64 `json:"typicalDay"`
}

// Upkeep is the engine's law of upkeep (town/src/upkeep.ts): what keeping a town costs, in points,
// and what happens when it is not paid. The service runs it over each customer's ledger.
type Upkeep struct {
	Power               float64 `json:"power"`
	PerHome             float64 `json:"perHome"`
	HomesPerUnpaidPoint float64 `json:"homesPerUnpaidPoint"`
	GranaryDays         float64 `json:"granaryDays"`
	RecoveryShare       float64 `json:"recoveryShare"`
	StockDays           float64 `json:"stockDays"`
	SustainWindowDays   int     `json:"sustainWindowDays"`
	ThrivingVitality    float64 `json:"thrivingVitality"`
	HungryVitality      float64 `json:"hungryVitality"`
	FamineVitality      float64 `json:"famineVitality"`
	AbandonedBelowHomes float64 `json:"abandonedBelowHomes"`
	RisingShare         float64 `json:"risingShare"`
}

// LedgerSample is a made-up ledger (points by day) and the engine's own answers for it, day by day.
type LedgerSample struct {
	CapacityFrom *int64 `json:"capacityFrom,omitempty"`
	Name         string `json:"name"`
	Ledger       []struct {
		Day    int64   `json:"day"`
		Points float64 `json:"points"`
		Aid    float64 `json:"aid"`
		Spent  float64 `json:"spent"`
	} `json:"ledger"`
	Answers []struct {
		Day         int64   `json:"day"`
		Started     bool    `json:"started"`
		Fed         bool    `json:"fed"`
		Rising      bool    `json:"rising"`
		Points      float64 `json:"points"`
		Today       float64 `json:"today"`
		Earned      float64 `json:"earned"`
		Kept        float64 `json:"kept"`
		Vitality    float64 `json:"vitality"`
		Granary     float64 `json:"granary"`
		GranaryCap  float64 `json:"granaryCap"`
		Upkeep      float64 `json:"upkeep"`
		RanOut      *int64  `json:"ranOut"`
		Sustainable float64 `json:"sustainable"`
		Aid         float64 `json:"aid"`
		Purse       float64 `json:"purse"`
		Spent30     float64 `json:"spent30"`
		Condition   string  `json:"condition"`
	} `json:"answers"`
}

// LoadLadder reads the embedded engine description.
func LoadLadder() (Ladder, error) {
	var l Ladder
	if err := json.Unmarshal(describeJSON, &l); err != nil {
		return l, fmt.Errorf("town: engine description: %w", err)
	}
	if len(l.Tiers) == 0 || l.Tiers[0].From != 0 {
		return l, fmt.Errorf("town: engine description has no ladder")
	}
	if l.Engagement.WeekPoints <= 0 || l.Engagement.RecentWeeks <= 0 || len(l.Engagement.CommitmentWeeks) != 4 {
		return l, fmt.Errorf("town: engine description has no engagement rules")
	}
	if len(l.Weather.Climate) != 12 || len(l.Weather.Skies) == 0 || len(l.Temperament.List) == 0 || l.Temperament.TermDays <= 0 {
		return l, fmt.Errorf("town: engine description has no weather or officials")
	}
	return l, nil
}

func clean(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
		return 0
	}
	return v
}

// TierOf is the tier lifetime points stand at.
func (l Ladder) TierOf(points float64) Tier {
	v := clean(points)
	found := l.Tiers[0]
	for _, t := range l.Tiers {
		if v >= t.From {
			found = t
		}
	}
	return found
}

// NextTier is the tier after the one lifetime points stand at, or nil at the top.
func (l Ladder) NextTier(points float64) *Tier {
	t := l.TierOf(points)
	if t.Index+1 >= len(l.Tiers) {
		return nil
	}
	next := l.Tiers[t.Index+1]
	return &next
}

// Progress is how far through its tier lifetime points are, on the engine's linear scale. The
// top tier keeps counting past 1.
func (l Ladder) Progress(points float64) float64 {
	v := clean(points)
	t := l.TierOf(v)
	top := t.From * 2
	if t.Index+1 < len(l.Tiers) {
		top = l.Tiers[t.Index+1].From
	}
	return math.Max(0, (v-t.From)/(top-t.From))
}

var numerals = []string{"", "", "二", "三", "四", "五", "六", "七", "八", "九", "十"}

// FreeStem is the first stem not in use, scanning from the seed's own (as the engine would name the
// town without one). Past the last stem, a numeral tells towns apart (青溪二村).
func (l Ladder) FreeStem(seed int64, used map[string]bool) string {
	n := len(l.Stems)
	if n == 0 {
		return ""
	}
	if seed < 0 {
		seed = -seed
	}
	start := int(seed % int64(n))
	for i := 0; i < n; i++ {
		if stem := l.Stems[(start+i)%n]; !used[stem] {
			return stem
		}
	}
	for k := 2; ; k++ {
		suffix := strconv.Itoa(k)
		if k < len(numerals) {
			suffix = numerals[k]
		}
		for i := 0; i < n; i++ {
			if stem := l.Stems[(start+i)%n] + suffix; !used[stem] {
				return stem
			}
		}
	}
}

// DayUse is one calendar day of a customer's ledger.
type DayUse struct {
	Date             time.Time `json:"-"` // the day's start in Asia/Shanghai
	Requests         float64   `json:"requests"`
	CNY              float64   `json:"cny"`
	InputTokens      float64   `json:"inputTokens"`
	OutputTokens     float64   `json:"outputTokens"`
	CacheWriteTokens float64   `json:"cacheWriteTokens"`
	CacheReadTokens  float64   `json:"cacheReadTokens"`
}

// DayAid is one calendar day of neighbours' grain for a town, in points.
type DayAid struct {
	Date   time.Time // the day's start in Asia/Shanghai
	Points float64
}

// DaySpent is one calendar day of what a town's official spent from its purse, in points.
type DaySpent struct {
	Date   time.Time // the day's start in Asia/Shanghai
	Points float64
}
