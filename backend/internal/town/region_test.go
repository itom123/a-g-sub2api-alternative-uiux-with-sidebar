package town

import (
	"context"
	"database/sql"
	"testing"

	"github.com/stretchr/testify/require"
)

func regionTown(id int64, seed int64) RegionTown {
	return RegionTown{UserID: id, PublicID: string(rune('a' + id)), Seed: seed, Founded: true}
}

func TestPlacementIsStableAndCollisionFree(t *testing.T) {
	towns := []RegionTown{regionTown(1, 10), regionTown(2, 10), regionTown(3, 99999), regionTown(4, 10+RegionSize*RegionSize)}
	first := placeTowns(towns)
	second := placeTowns(towns)
	require.Equal(t, first, second, "the same towns land on the same cells")
	cells := map[[2]int]bool{}
	for _, c := range first {
		require.False(t, cells[c], "one town per cell")
		require.True(t, c[0] >= 0 && c[0] < RegionSize && c[1] >= 0 && c[1] < RegionSize)
		cells[c] = true
	}
	// A town already placed keeps its cell; nobody else may take it.
	towns[0].X, towns[0].Y = sql.NullInt64{Int64: 5, Valid: true}, sql.NullInt64{Int64: 5, Valid: true}
	again := placeTowns(towns)
	_, moved := again[1]
	require.False(t, moved)
	for _, c := range again {
		require.NotEqual(t, [2]int{5, 5}, c)
	}
}

func TestNeighboursAreNearestAndBounded(t *testing.T) {
	at := func(id, x, y int64) RegionTown {
		t := regionTown(id, id)
		t.X, t.Y = sql.NullInt64{Int64: x, Valid: true}, sql.NullInt64{Int64: y, Valid: true}
		return t
	}
	towns := []RegionTown{at(1, 0, 0), at(2, 1, 0), at(3, 0, 2), at(4, 10, 10), at(5, 30, 30)}
	n := neighboursOf(towns)
	require.Len(t, n[1], neighbourCount)
	require.Equal(t, int64(2), n[1][0].UserID)
	require.Equal(t, int64(3), n[1][1].UserID)
	for id, ns := range n {
		for _, other := range ns {
			require.NotEqual(t, id, other.UserID, "never its own neighbour")
		}
	}
}

func TestTradeNeedsSurplusAndShortage(t *testing.T) {
	rich := Summary{Stock: map[string]int{"planks": 80, "fish": 70, "stone": 10}}
	poor := Summary{Stock: map[string]int{"planks": 3, "fish": 40, "stone": 0}}
	good, ok := tradeFor(rich, poor)
	require.True(t, ok)
	require.Equal(t, "planks", good, "fish is not short there; planks are")
	_, ok = tradeFor(poor, rich)
	require.False(t, ok)
}

func TestPictureKinds(t *testing.T) {
	require.Equal(t, "image/jpeg", pictureType([]byte{0xff, 0xd8, 0xff, 0xe0}))
	require.Equal(t, "image/png", pictureType([]byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0}))
	require.Equal(t, "image/webp", pictureType([]byte("RIFF\x00\x00\x00\x00WEBPVP8 ")))
	require.Equal(t, "", pictureType([]byte("<svg onload=alert(1)>")))
	require.Equal(t, "", pictureType(nil))
}

func TestSeedsAreFixedPerCustomerAndKey(t *testing.T) {
	a := &Service{cfg: Config{Secret: []byte("one")}}
	b := &Service{cfg: Config{Secret: []byte("two")}}
	require.Equal(t, a.SeedOf(42), a.SeedOf(42))
	require.NotEqual(t, a.SeedOf(42), a.SeedOf(43))
	require.NotEqual(t, a.SeedOf(42), b.SeedOf(42), "seeds cannot be guessed from user ids")
	require.Positive(t, a.SeedOf(42))
	require.Less(t, a.SeedOf(42), int64(1<<31))
}

func TestDisabledServiceStartsAndStops(t *testing.T) {
	s := NewService(nil, Config{Enabled: true})
	require.False(t, s.Enabled(), "no database: the town stays off")
	s.Start()
	s.Stop()
	s.Stop()
	off := NewService(nil, Config{})
	off.Start()
	off.Stop()
	state, err := off.State(context.Background(), 1)
	require.NoError(t, err)
	require.Equal(t, StateView{}, state, "off: the sidebar hides the town")
}
