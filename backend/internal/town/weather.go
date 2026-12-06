package town

import (
	"math"
	"time"
)

// The weather, its disasters and the officials' temperaments, as the engine defines them
// (town/src/chance.ts, weather.ts, temperament.ts). The tables come from describe.json; the
// arithmetic is the engine's, line for line, and TestWeatherMatchesEngine checks it sample by
// sample. AG needs them to show a town's weather and official, to know when a disaster is due (so
// the engine runs that day), how often an official holds huddles, and how officials deal with
// their neighbours.

// Purposes, as chance.ts numbers them.
const (
	purposeSky         = 1
	purposeKeep        = 2
	purposeDisaster    = 3
	purposeSeverity    = 4
	purposeTemperament = 5
)

// CatchUpDays are the days back the engine catches up on disasters a town has not had.
const CatchUpDays = 3

// mix is one 32-bit mixing step (a xor-multiply, then murmur3's finaliser).
func mix(h, v uint32) uint32 {
	x := (h^v)*0x9e3779b1 + 0x7f4a7c15
	x = (x ^ (x >> 16)) * 0x85ebca6b
	x = (x ^ (x >> 13)) * 0xc2b2ae35
	return x ^ (x >> 16)
}

// chance is a number in [0, 1) from whole numbers, each taken modulo 2^32.
func chance(parts ...int64) float64 {
	h := uint32(0x2545f491)
	for _, p := range parts {
		h = mix(h, uint32(p))
	}
	return float64(h) / 4294967296
}

// WeatherRules are the engine's climate.
type WeatherRules struct {
	AreaCells      int         `json:"areaCells"`
	Persist        float64     `json:"persist"`
	Memory         int64       `json:"memory"`
	SpellDays      int         `json:"spellDays"`
	DroughtWetDays int         `json:"droughtWetDays"`
	FloodDownpours int         `json:"floodDownpours"`
	TyphoonMonths  []int       `json:"typhoonMonths"`
	Skies          []string    `json:"skies"`
	Climate        [][]float64 `json:"climate"`
	Disasters      []string    `json:"disasters"`
}

// Weather is a day's weather in one area of the region.
type Weather struct {
	Day     int64   `json:"day"`
	Month   int     `json:"month"`
	Sky     string  `json:"sky"`
	Spell   *string `json:"spell"`
	Typhoon bool    `json:"typhoon"`
}

// Strike is the disaster that strikes a town on a day.
type Strike struct {
	Disaster string  `json:"disaster"`
	Severity float64 `json:"severity"`
}

// Temperament is an official's temperament, with what the engine derives from it.
type Temperament struct {
	ID             string  `json:"id"`
	ZH             string  `json:"zh"`
	EN             string  `json:"en"`
	Diligence      float64 `json:"diligence"`
	Thrift         float64 `json:"thrift"`
	Foresight      float64 `json:"foresight"`
	Boldness       float64 `json:"boldness"`
	Vanity         float64 `json:"vanity"`
	Generosity     float64 `json:"generosity"`
	Shrewdness     float64 `json:"shrewdness"`
	Weight         float64 `json:"weight"`
	HuddleHours    float64 `json:"huddleHours"`
	ReserveShare   float64 `json:"reserveShare"`
	NoticeChance   float64 `json:"noticeChance"`
	SlipChance     float64 `json:"slipChance"`
	RebuildPace    float64 `json:"rebuildPace"`
	KeepsWatches   bool    `json:"keepsWatches"`
	PreparedFactor float64 `json:"preparedFactor"`
}

// TemperamentRules are the engine's officials.
type TemperamentRules struct {
	TermDays int64         `json:"termDays"`
	List     []Temperament `json:"list"`
}

// monthOf is the month (1–12) of a calendar day number.
func monthOf(day int64) int { return int(time.Unix(day*86400, 0).UTC().Month()) }

// AreaOf is the weather area a region cell lies in.
func (l Ladder) AreaOf(x, y int64) [2]int {
	n := int64(l.Weather.AreaCells)
	if n <= 0 {
		n = 16
	}
	return [2]int{int(max(0, x) / n), int(max(0, y) / n)}
}

func (l Ladder) skyIndex(sky string) int {
	for i, s := range l.Weather.Skies {
		if s == sky {
			return i
		}
	}
	return 0
}

func (l Ladder) drawnSky(day int64, ax, ay int) string {
	odds := l.Weather.Climate[monthOf(day)-1]
	r := chance(purposeSky, day, int64(ax), int64(ay))
	acc := 0.0
	for i, s := range l.Weather.Skies {
		acc += odds[i]
		if r < acc {
			return s
		}
	}
	return "clear"
}

// skies are the skies of count days ending on day, oldest first.
func (l Ladder) skies(day int64, ax, ay int, count int) []string {
	first := day - int64(count) + 1
	sky := l.drawnSky(first-l.Weather.Memory, ax, ay)
	out := make([]string, 0, count)
	for d := first - l.Weather.Memory + 1; d <= day; d++ {
		odds := l.Weather.Climate[monthOf(d)-1]
		keep := chance(purposeKeep, d, int64(ax), int64(ay)) < l.Weather.Persist && odds[l.skyIndex(sky)] > 0
		if !keep {
			sky = l.drawnSky(d, ax, ay)
		}
		if d >= first {
			out = append(out, sky)
		}
	}
	return out
}

func wetSky(s string) bool { return s == "rain" || s == "downpour" || s == "snow" }

// WeatherOn is a day's weather in an area.
func (l Ladder) WeatherOn(day int64, ax, ay int) Weather {
	days := l.skies(day, ax, ay, l.Weather.SpellDays)
	sky := days[len(days)-1]
	month := monthOf(day)
	downpours, wetBefore, wet := 0, 0, 0
	for i, s := range days {
		if i >= len(days)-4 && s == "downpour" {
			downpours++
		}
		if i >= len(days)-5 && i < len(days)-1 && wetSky(s) {
			wetBefore++
		}
		if wetSky(s) {
			wet++
		}
	}
	w := Weather{Day: day, Month: month, Sky: sky}
	flood := downpours >= l.Weather.FloodDownpours || (sky == "downpour" && wetBefore >= 3)
	drought := !flood && month >= 4 && month <= 10 && wet <= l.Weather.DroughtWetDays
	switch {
	case flood:
		spell := "flood"
		w.Spell = &spell
	case drought:
		spell := "drought"
		w.Spell = &spell
	}
	if sky == "gale" {
		for _, m := range l.Weather.TyphoonMonths {
			if m == month {
				w.Typhoon = true
			}
		}
	}
	return w
}

func pick(ok bool, a, b float64) float64 {
	if ok {
		return a
	}
	return b
}

// disasterOdds are a disaster's chance on a day of this weather, by kind.
func disasterOdds(w Weather) map[string]float64 {
	spell := ""
	if w.Spell != nil {
		spell = *w.Spell
	}
	fire := 0.004 * pick(spell == "drought", 5, 1) * pick(w.Sky == "heat", 2.5, 1) * pick(w.Sky == "gale", 2, 1) * pick(wetSky(w.Sky), 0.25, 1)
	return map[string]float64{
		"storm": pick(w.Sky == "gale", pick(w.Typhoon, 0.4, 0.15), 0),
		"flood": pick(spell == "flood", 0.2, 0),
		"frost": pick(w.Sky == "frost" || w.Sky == "snow", 0.12, 0),
		"fire":  fire,
		"pests": pick(w.Month >= 5 && w.Month <= 9 && (w.Sky == "rain" || w.Sky == "cloudy" || w.Sky == "heat"), 0.012, 0),
	}
}

// DisasterOn is the disaster that strikes a town on a day of this weather, if any.
func (l Ladder) DisasterOn(seed int64, w Weather) *Strike {
	odds := disasterOdds(w)
	r := chance(purposeDisaster, w.Day, seed)
	acc := 0.0
	for _, d := range l.Weather.Disasters {
		acc += odds[d]
		if r < acc {
			// JavaScript rounds the product before the addition. The explicit
			// conversion preserves that rounding on architectures that fuse them.
			return &Strike{Disaster: d, Severity: 0.3 + float64(0.7*chance(purposeSeverity, w.Day, seed))}
		}
	}
	return nil
}

// TermOf is the term a calendar day falls in for a town.
func (l Ladder) TermOf(seed, day int64) int64 {
	n := l.Temperament.TermDays
	return int64(math.Floor(float64(day+int64(uint32(seed)%uint32(n))) / float64(n)))
}

// TermStart is the first calendar day of a town's term.
func (l Ladder) TermStart(seed, term int64) int64 {
	n := l.Temperament.TermDays
	return term*n - int64(uint32(seed)%uint32(n))
}

// TemperamentOf is the temperament of the official in office for a tier and term.
func (l Ladder) TemperamentOf(seed int64, tier int, term int64) Temperament {
	total := 0.0
	for _, t := range l.Temperament.List {
		total += t.Weight
	}
	r := chance(purposeTemperament, seed, int64(tier), term) * total
	acc := 0.0
	for _, t := range l.Temperament.List {
		acc += t.Weight
		if r < acc {
			return t
		}
	}
	return l.Temperament.List[0]
}

// Official is the official in office in a town on a day: its temperament and term.
func (l Ladder) Official(seed int64, tier int, day int64) (Temperament, int64) {
	term := l.TermOf(seed, day)
	return l.TemperamentOf(seed, tier, term), term
}

// townArea is the weather area of a town: its region cell, or before it is placed, the cell its
// seed would start from.
func (l Ladder) townArea(seed int64, x, y *int64) [2]int {
	if x != nil && y != nil {
		return l.AreaOf(*x, *y)
	}
	n := ((seed % (RegionSize * RegionSize)) + RegionSize*RegionSize) % (RegionSize * RegionSize)
	return l.AreaOf(n%RegionSize, n/RegionSize)
}
