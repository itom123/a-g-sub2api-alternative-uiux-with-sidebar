//go:build unit

package service

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Section 50: only the restorer of usage_renewal_recovery.go lifts a stop, by
// the owner's switch and rules, and it writes an audit line. Official versions
// from v0.2.33 on also clear the rate limit of a Claude login inside each fresh
// usage read. That step must stay behind the constant, and the constant off.
func TestForkUsageReadAloneLiftsNoRateLimit(t *testing.T) {
	require.False(t, usageReadLiftsAnthropicRateLimit)

	src, err := os.ReadFile("account_usage_service.go")
	require.NoError(t, err)
	text := string(src)
	const call = "recoverAnthropicOAuthAccountRateLimit(ctx, s.accountRepo, account, apiResp)"
	require.Equal(t, 1, strings.Count(text, call), "one call site is expected; guard each new one")
	at := strings.Index(text, call)
	before := text[:at]
	gate := strings.LastIndex(before, "if ")
	require.Contains(t, before[gate:], "usageReadLiftsAnthropicRateLimit", "the official restore must stay behind the fork's rule")
}
