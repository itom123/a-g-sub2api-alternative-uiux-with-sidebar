package town

import (
	"database/sql"
	"testing"

	"github.com/stretchr/testify/require"
)

func syntheticWorld(fill func(x, y int) string) AtlasProfile {
	p := AtlasProfile{Terrain: make([]string, atlasSize*atlasSize), Elevation: make([]float64, atlasSize*atlasSize)}
	for i := range p.Terrain {
		c := atlasCell(i)
		p.Terrain[i] = fill(c[0], c[1])
		p.Elevation[i] = 0.3
	}
	return p
}

func TestGeographyReadsTheLandAroundATown(t *testing.T) {
	// Farmland, a sea three cells north, a lake to the west, a river running past to the east.
	p := syntheticWorld(func(x, y int) string {
		switch {
		case y <= 67:
			return "sea"
		case x == 67 && y == 72:
			return "lake"
		default:
			return "farmland"
		}
	})
	p.Rivers = []AtlasPath{{{72, 60}, {72, 70}, {72, 80}}}
	f := p.geographyAt(AtlasCell{70, 70})
	require.Equal(t, 1, f.Version)
	total := 0.0
	for _, s := range f.Shares {
		total += s
	}
	require.InDelta(t, 1, total, 0.01, "shares of the 11 × 11 cells around the town")
	require.True(t, f.Coast, "the sea within four cells")
	require.Equal(t, 1, f.SeaSides, "the sea lies north")
	require.True(t, f.Lake)
	require.True(t, f.River, "a river within two cells")
	require.Equal(t, 2, f.RiverSides&2, "the river runs past to the east")
	require.Zero(t, f.Relief, "flat land")

	inland := syntheticWorld(func(x, y int) string {
		if (x+y)%3 == 0 {
			return "desert"
		}
		return "hills"
	})
	g := inland.geographyAt(AtlasCell{70, 70})
	require.False(t, g.Coast)
	require.Zero(t, g.SeaSides)
	require.False(t, g.River)
	require.Greater(t, g.Shares["desert"], 0.3)
}

func TestGeographyNeedsAPlaceInTheWorld(t *testing.T) {
	s := &Service{}
	p := syntheticWorld(func(int, int) string { return "plain" })
	require.Nil(t, s.geographyFor(nil, &TownRow{}), "no world: the engine draws a land from the seed")
	require.Nil(t, s.geographyFor(&p, &TownRow{}), "a town not yet placed")
	placed := &TownRow{RegionX: sql.NullInt64{Int64: 3, Valid: true}, RegionY: sql.NullInt64{Int64: 4, Valid: true}}
	f := s.geographyFor(&p, placed)
	require.NotNil(t, f)
	require.InDelta(t, 1, f.Shares["plain"], 1e-9)
}
