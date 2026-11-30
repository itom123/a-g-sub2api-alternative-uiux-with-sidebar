package arcade

import (
	"encoding/json"
	"github.com/stretchr/testify/require"
	"os"
	"testing"
)

func TestReplayAgreesWithBrowser(t *testing.T) {
	data, err := os.ReadFile("testdata/replays.json")
	require.NoError(t, err)
	var examples []struct {
		Trace                    string
		Points, Remaining, Lives int
	}
	require.NoError(t, json.Unmarshal(data, &examples))
	for _, example := range examples {
		g := newGame()
		for i := range len(example.Trace) {
			g.step(example.Trace[i])
		}
		require.Equal(t, example.Remaining, g.remaining)
		require.Equal(t, example.Lives, g.lives)
		points, err := replay(example.Trace)
		require.NoError(t, err)
		require.Equal(t, example.Points, points)
		_, err = replay(example.Trace + "L")
		require.Error(t, err)
	}
}
