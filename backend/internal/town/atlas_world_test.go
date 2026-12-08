package town

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAtlasGenerationIsStableAndPreservesLegacy(t *testing.T) {
	seed := []byte("synthetic-atlas-key-not-a-credential")
	cells := []AtlasCell{{0, 0}, {47, 47}, {24, 24}, {3, 41}}
	a, err := generateAtlas(seed, cells)
	require.NoError(t, err)
	b, err := generateAtlas(seed, []AtlasCell{{3, 41}, {24, 24}, {47, 47}, {0, 0}, {24, 24}})
	require.NoError(t, err)
	aa, err := json.Marshal(a)
	require.NoError(t, err)
	bb, err := json.Marshal(b)
	require.NoError(t, err)
	require.Equal(t, string(aa), string(bb), "SQL row order and duplicate footprints cannot reroll the world")
	var stored AtlasProfile
	require.NoError(t, json.Unmarshal(aa, &stored))
	require.NoError(t, stored.validate())
	require.Equal(t, a, stored)
	for _, c := range cells {
		centre := AtlasCell{c[0] + atlasOrigin, c[1] + atlasOrigin}
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				at := AtlasCell{centre[0] + dx, centre[1] + dy}
				require.False(t, math.IsInf(atlasTerrainCosts[a.Terrain[atlasIndex(at)]], 1))
			}
		}
		for _, weather := range []string{"clear", "rain", "downpour", "snow"} {
			route, err := a.route(centre, AtlasCell{72, 72}, weather)
			require.NoError(t, err)
			require.NotNil(t, route.Hours, "legacy access remains usable during %s", weather)
		}
	}
	require.Len(t, a.Counties, 9)
	require.Equal(t, "legacy", a.Counties[4].ID)
	require.Equal(t, AtlasCell{48, 48}, a.Counties[4].Origin)
	require.NotEmpty(t, a.Deposits)
	require.NotEmpty(t, a.Rivers)
}

func TestAtlasSeedsProduceDistinctCoherentGeography(t *testing.T) {
	seen := map[string]bool{}
	allKinds := map[string]bool{}
	resources := map[string]bool{}
	for _, seed := range []string{"synthetic-world-alpha", "synthetic-world-bravo", "synthetic-world-charlie", "synthetic-world-delta", "synthetic-world-echo"} {
		p, err := generateAtlas([]byte(seed), []AtlasCell{{0, 0}, {47, 47}})
		require.NoError(t, err)
		text, err := json.Marshal(p.Terrain)
		require.NoError(t, err)
		require.False(t, seen[string(text)])
		seen[string(text)] = true
		for _, kind := range p.Terrain {
			allKinds[kind] = true
		}
		for _, d := range p.Deposits {
			resources[d.Kind] = true
			require.GreaterOrEqual(t, d.Quantity, d.Band*1000)
			require.Less(t, d.Quantity, (d.Band+1)*1000)
		}
		for _, path := range p.Rivers {
			for i := 1; i < len(path); i++ {
				require.Less(t, p.Elevation[atlasIndex(path[i])], p.Elevation[atlasIndex(path[i-1])], "rivers must never climb or cycle")
			}
		}
	}
	for terrain := range atlasTerrainCosts {
		require.True(t, allKinds[terrain], "missing terrain family %s across five worlds", terrain)
	}
	for kind := range atlasResourceKinds {
		require.True(t, resources[kind], "missing resource family %s across five worlds", kind)
	}
}

func TestAtlasRejectsInvalidStoredProfilesWithoutRerolling(t *testing.T) {
	p, err := generateAtlas([]byte("synthetic-validation-key"), nil)
	require.NoError(t, err)
	encoded, err := json.Marshal(p)
	require.NoError(t, err)
	changes := map[string]func(*AtlasProfile){
		"future version":      func(p *AtlasProfile) { p.Version = 2 },
		"wrong dimensions":    func(p *AtlasProfile) { p.Size = 96 },
		"truncated ground":    func(p *AtlasProfile) { p.Terrain = p.Terrain[:20] },
		"unknown ground":      func(p *AtlasProfile) { p.Terrain[0] = "invented" },
		"nonfinite elevation": func(p *AtlasProfile) { p.Elevation[0] = math.NaN() },
		"unsafe footprint":    func(p *AtlasProfile) { p.Protected = []AtlasCell{{-1, 0}} },
		"broken road":         func(p *AtlasProfile) { p.Roads = []AtlasPath{{{1, 1}, {10, 10}}} },
		"negative reserve":    func(p *AtlasProfile) { p.Deposits[0].Quantity = -1 },
		"duplicate reserve":   func(p *AtlasProfile) { p.Deposits = append(p.Deposits, p.Deposits[0]) },
	}
	for name, change := range changes {
		t.Run(name, func(t *testing.T) {
			var q AtlasProfile
			require.NoError(t, json.Unmarshal(encoded, &q))
			change(&q)
			require.Error(t, q.validate())
		})
	}
	_, err = generateAtlas([]byte("short"), nil)
	require.Error(t, err)
	_, err = generateAtlas([]byte("synthetic-validation-key"), []AtlasCell{{48, 0}})
	require.Error(t, err)
}

func flatAtlas(t *testing.T) AtlasProfile {
	t.Helper()
	p, err := generateAtlas([]byte("synthetic-routing-key"), nil)
	require.NoError(t, err)
	for i := range p.Terrain {
		p.Terrain[i] = "plain"
		p.Elevation[i] = .5
	}
	p.Roads = nil
	p.Rivers = nil
	p.Deposits = nil
	return p
}

func TestAtlasRouteWeatherCostsAreSymmetricAndNeverRewardBadWeather(t *testing.T) {
	p := flatAtlas(t)
	from, to := AtlasCell{60, 60}, AtlasCell{70, 66}
	for i := 61; i < 70; i++ {
		p.Terrain[atlasIndex(AtlasCell{i, 63})] = "hills"
	}
	dry, err := p.route(from, to, "clear")
	require.NoError(t, err)
	require.NotNil(t, dry.Hours)
	for _, weather := range []string{"clear", "rain", "downpour", "snow", "frost", "gale", "typhoon"} {
		a, err := p.route(from, to, weather)
		require.NoError(t, err)
		require.NotNil(t, a.Hours)
		b, err := p.route(to, from, weather)
		require.NoError(t, err)
		require.NotNil(t, b.Hours)
		require.GreaterOrEqual(t, *a.Hours, *dry.Hours)
		require.Equal(t, *a.Hours, *b.Hours)
		require.Equal(t, from, a.Cells[0])
		require.Equal(t, to, a.Cells[len(a.Cells)-1])
		require.Greater(t, a.Distance, 0.)
	}
}

func TestAtlasClosedFordAndDiagonalCornerHaveNoInventedRoute(t *testing.T) {
	p := flatAtlas(t)
	from, to := AtlasCell{60, 60}, AtlasCell{62, 60}
	for i := range p.Terrain {
		p.Terrain[i] = "sea"
	}
	for x := 60; x <= 62; x++ {
		p.Terrain[atlasIndex(AtlasCell{x, 60})] = "plain"
	}
	p.Rivers = []AtlasPath{{{61, 59}, {61, 60}, {61, 61}}}
	p.Elevation[atlasIndex(AtlasCell{61, 59})] = .6
	p.Elevation[atlasIndex(AtlasCell{61, 61})] = .4
	a, err := p.route(from, to, "rain")
	require.NoError(t, err)
	require.NotNil(t, a.Hours)
	b, err := p.route(from, to, "downpour")
	require.NoError(t, err)
	require.Nil(t, b.Hours)
	require.Empty(t, b.Cells)
	// Existing compatibility road crossings remain serviceable but weather still slows them.
	p.Roads = []AtlasPath{{{60, 60}, {61, 60}, {62, 60}}}
	b, err = p.route(from, to, "downpour")
	require.NoError(t, err)
	require.NotNil(t, b.Hours)
	p.Rivers = nil
	p.Roads = nil
	p.Terrain[atlasIndex(AtlasCell{61, 60})] = "sea"
	p.Terrain[atlasIndex(AtlasCell{61, 61})] = "plain"
	c, err := p.route(from, AtlasCell{61, 61}, "clear")
	require.NoError(t, err)
	require.Nil(t, c.Hours, "a diagonal cannot cross two impassable corner cells")
	_, err = p.route(AtlasCell{-1, 0}, to, "clear")
	require.Error(t, err)
	_, err = p.route(from, to, "magic")
	require.Error(t, err)
}
