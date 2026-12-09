package town

import "math"

// GeographyFacts is what lies around a town in AG's world, as the engine reads it (town/src/geography.ts):
// the shares of each terrain within five cells, rivers, sea and lakes near it, its elevation and relief, and
// the sides the sea and the nearest river lie on (bits: 1 north, 2 east, 4 south, 8 west). The engine turns
// them into the town's land: how fast its crops, woods and fish come back and how harsh it is to live on.
type GeographyFacts struct {
	Version    int                `json:"version"`
	Shares     map[string]float64 `json:"shares"`
	River      bool               `json:"river"`
	Coast      bool               `json:"coast"`
	Lake       bool               `json:"lake"`
	Elevation  float64            `json:"elevation"`
	Relief     float64            `json:"relief"`
	SeaSides   int                `json:"seaSides,omitempty"`
	RiverSides int                `json:"riverSides,omitempty"`
}

// geographyRadius is how far around a town its land is read, in world cells.
const geographyRadius = 5

// sideOf is the compass bit a cell lies on from the town: the axis it is furthest along.
func sideOf(dx, dy int) int {
	if dx == 0 && dy == 0 {
		return 0
	}
	if absInt(dy) >= absInt(dx) {
		if dy < 0 {
			return 1
		}
		return 4
	}
	if dx > 0 {
		return 2
	}
	return 8
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

// geographyAt reads the land around a world cell: deterministic from the stored world, never a draw.
func (p AtlasProfile) geographyAt(c AtlasCell) GeographyFacts {
	f := GeographyFacts{Version: 1, Shares: map[string]float64{}}
	if len(p.Terrain) != atlasSize*atlasSize || len(p.Elevation) != atlasSize*atlasSize {
		return f
	}
	inside := func(x, y int) bool { return x >= 0 && y >= 0 && x < atlasSize && y < atlasSize }
	count, sum, sumSq := 0.0, 0.0, 0.0
	// Sides are named by where most of the sea (or river) lies: a side with a quarter of it or more.
	sea, river := map[int]int{}, map[int]int{}
	sides := func(by map[int]int) int {
		total, bits := 0, 0
		for _, n := range by {
			total += n
		}
		for side, n := range by {
			if total > 0 && n*4 >= total {
				bits |= side
			}
		}
		return bits
	}
	for dy := -geographyRadius; dy <= geographyRadius; dy++ {
		for dx := -geographyRadius; dx <= geographyRadius; dx++ {
			x, y := c[0]+dx, c[1]+dy
			if !inside(x, y) {
				continue
			}
			i := atlasIndex(AtlasCell{x, y})
			t := p.Terrain[i]
			f.Shares[t]++
			count++
			e := p.Elevation[i]
			sum += e
			sumSq += e * e
			d := max(absInt(dx), absInt(dy))
			if t == "sea" && d <= 4 {
				f.Coast = true
			}
			if t == "sea" && d <= 6 {
				sea[sideOf(dx, dy)]++
			}
			if t == "lake" && d <= 3 {
				f.Lake = true
			}
		}
	}
	if count > 0 {
		for t, n := range f.Shares {
			f.Shares[t] = math.Round(n/count*1000) / 1000
		}
		mean := sum / count
		f.Elevation = math.Round(mean*1000) / 1000
		f.Relief = math.Round(math.Sqrt(math.Max(0, sumSq/count-mean*mean))*1000) / 1000
	}
	for _, path := range p.Rivers {
		for _, r := range path {
			dx, dy := r[0]-c[0], r[1]-c[1]
			d := max(absInt(dx), absInt(dy))
			if d <= 2 {
				f.River = true
			}
			if d <= 4 {
				river[sideOf(dx, dy)]++
			}
		}
	}
	if f.Coast {
		f.SeaSides = sides(sea)
	}
	if f.River {
		f.RiverSides = sides(river)
	}
	return f
}

// geographyFor is a town's land, or nil when the world is off or the town has no place in it yet (the
// engine then draws a land from the town's seed).
func (s *Service) geographyFor(p *AtlasProfile, t *TownRow) *GeographyFacts {
	if p == nil || t == nil || !t.RegionX.Valid || !t.RegionY.Valid {
		return nil
	}
	x, y := int(t.RegionX.Int64), int(t.RegionY.Int64)
	if x < 0 || y < 0 || x >= 48 || y >= 48 {
		return nil
	}
	f := p.geographyAt(AtlasCell{x + atlasOrigin, y + atlasOrigin})
	if len(f.Shares) == 0 {
		return nil
	}
	return &f
}
