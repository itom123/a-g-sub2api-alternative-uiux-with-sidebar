package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStreamClientDisconnectTimeout(t *testing.T) {
	resetViperWithJWTSecret(t)
	cfg, err := Load()
	require.NoError(t, err)
	require.Equal(t, 600, cfg.Gateway.StreamClientDisconnectTimeout)
	// The idle cut-off for a silent upstream stays shorter.
	require.Less(t, cfg.Gateway.StreamDataIntervalTimeout, cfg.Gateway.StreamClientDisconnectTimeout)

	for value, wantErr := range map[int]string{
		0:    "",
		30:   "",
		1800: "",
		-1:   "gateway.stream_client_disconnect_timeout must be non-negative",
		29:   "gateway.stream_client_disconnect_timeout must be 0 or between 30-1800 seconds",
		1801: "gateway.stream_client_disconnect_timeout must be 0 or between 30-1800 seconds",
	} {
		cfg.Gateway.StreamClientDisconnectTimeout = value
		if err := cfg.Validate(); wantErr == "" {
			require.NoError(t, err, "value %d", value)
		} else {
			require.EqualError(t, err, wantErr)
		}
	}
}
