package desktopkeys

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestVerifiedCutoverRequiresPastWholeUTCSeconds(t *testing.T) {
	now := time.Date(2026, 12, 15, 13, 0, 0, 0, time.UTC)
	for _, value := range []string{"", " ", "automatic", strings.Repeat("0", 1024),
		"2026-12-15T13:00:01Z", "2026-12-15T12:00:00+01:00", "2026-12-15T12:00:00.1Z",
		"2026-12-15T12:00:00", "0001-01-01T00:00:00Z", "2026-12-32T12:00:00Z"} {
		require.Nil(t, parseCutover(value, now))
	}
	valid := parseCutover("2026-12-15T12:00:00Z", now)
	require.NotNil(t, valid)
	require.Equal(t, now.Add(-time.Hour), *valid)
}
