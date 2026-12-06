package town

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
)

// The Go copy of the engine's chance, weather, disasters and officials must agree with the
// engine's own, sample by sample (describe.json).
func TestWeatherMatchesEngine(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	require.NotEmpty(t, l.ChanceSamples)
	for _, s := range l.ChanceSamples {
		parts := make([]int64, len(s.Parts))
		for i, p := range s.Parts {
			parts[i] = int64(p)
		}
		require.Equal(t, s.Value, chance(parts...), "chance of %v", s.Parts)
	}
	require.NotEmpty(t, l.WeatherSamples)
	for _, s := range l.WeatherSamples {
		require.Equal(t, s.Weather, l.WeatherOn(s.Day, s.Area[0], s.Area[1]), "weather on day %d in %v", s.Day, s.Area)
	}
	strikes := 0
	for _, s := range l.DisasterSamples {
		got := l.DisasterOn(s.Seed, l.WeatherOn(s.Day, s.Area[0], s.Area[1]))
		at := fmt.Sprintf("seed %d, day %d", s.Seed, s.Day)
		if s.Strike == nil {
			require.Nil(t, got, at)
			continue
		}
		strikes++
		require.NotNil(t, got, at)
		require.Equal(t, s.Strike.Disaster, got.Disaster, at)
		require.Equal(t, s.Strike.Severity, got.Severity, at)
	}
	require.Greater(t, strikes, 50, "the samples hold disasters of every kind")
	require.NotEmpty(t, l.TemperamentSamples)
	for _, s := range l.TemperamentSamples {
		term := l.TermOf(s.Seed, s.Day)
		require.Equal(t, s.Term, term, "term of seed %d on day %d", s.Seed, s.Day)
		require.Equal(t, s.TermStart, l.TermStart(s.Seed, term))
		require.Equal(t, s.Temperament, l.TemperamentOf(s.Seed, s.Tier, term).ID, "official of seed %d, tier %d, term %d", s.Seed, s.Tier, term)
	}
}

func TestTownAreaBeforeAndAfterPlacing(t *testing.T) {
	l, err := LoadLadder()
	require.NoError(t, err)
	x, y := int64(40), int64(17)
	require.Equal(t, [2]int{2, 1}, l.townArea(5, &x, &y))
	require.Equal(t, [2]int{0, 0}, l.AreaOf(-3, 5))
	a := l.townArea(-7, nil, nil)
	require.True(t, a[0] >= 0 && a[0] < 3 && a[1] >= 0 && a[1] < 3)
}
