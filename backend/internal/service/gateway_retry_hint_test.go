package service

import (
	"errors"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	pkgerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOriginBillingRetryHintFixedVersusRollingAndTransient(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name string
		err  error
		stop bool
	}{
		{"calendar subscription day", ErrDailyLimitExceeded, true},
		{"calendar platform day", ErrUserPlatformDailyQuotaExhausted, true},
		{"calendar platform week", ErrUserPlatformWeeklyQuotaExhausted, true},
		{"wrapped calendar", fmt.Errorf("wrapped: %w", ErrDailyLimitExceeded), true},
		{"balance eligibility", ErrInsufficientBalance, true},
		{"rolling subscription week", ErrWeeklyLimitExceeded, false},
		{"rolling subscription month", ErrMonthlyLimitExceeded, false},
		{"rolling platform month", ErrUserPlatformMonthlyQuotaExhausted, false},
		{"rolling key 5h", ErrAPIKeyRateLimit5hExceeded, false},
		{"rolling key 1d", ErrAPIKeyRateLimit1dExceeded, false},
		{"rolling key 7d", ErrAPIKeyRateLimit7dExceeded, false},
		{"RPM user", ErrUserRPMExceeded, false},
		{"RPM group", ErrGroupRPMExceeded, false},
		{"billing outage", ErrBillingServiceUnavailable, false},
		{"total requires explicit key decision", ErrAPIKeyQuotaExhausted, false},
		{"untyped lookalike", errors.New(ErrDailyLimitExceeded.Error()), false},
		{"generic 429 lookalike", pkgerrors.TooManyRequests("PROVIDER_LIMIT", "daily quota exhausted"), false},
		{"nil", nil, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(r)
			c.Header("Retry-After", "60")
			ApplyOriginBillingRetryHint(c, tc.err)
			want := ""
			if tc.stop {
				want = "false"
			}
			require.Equal(t, want, r.Header().Get("x-should-retry"))
			require.Equal(t, "60", r.Header().Get("Retry-After"))
			require.Empty(t, r.Header().Get("retry-after-ms"), "fallback 60 is not reset metadata")
			require.Zero(t, r.Body.Len())
		})
	}
}

func TestOriginBillingRetryHintOnlyUsesValidFutureResetMetadata(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct{ raw, want string }{
		{"", ""}, {"invalid", ""}, {now.Format(time.RFC3339), ""},
		{now.Add(-time.Second).Format(time.RFC3339), ""},
		{now.Add(25 * time.Second).Format(time.RFC3339), "25000"},
		{"9999-01-01T00:00:00Z", ""},
	} {
		r := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(r)
		c.Header("Retry-After", "60")
		err := ErrUserPlatformDailyQuotaExhausted.WithMetadata(map[string]string{"window_resets_at": tc.raw})
		applyOriginBillingRetryHintAt(c, err, now)
		require.Equal(t, "false", r.Header().Get("x-should-retry"))
		require.Equal(t, tc.want, r.Header().Get("retry-after-ms"))
		require.Equal(t, "60", r.Header().Get("Retry-After"))
	}
	r := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(r)
	c.String(200, "stream")
	applyOriginBillingRetryHintAt(c, ErrDailyLimitExceeded.WithMetadata(map[string]string{
		"window_resets_at": now.Add(time.Hour).Format(time.RFC3339)}), now)
	require.Empty(t, r.Header().Get("x-should-retry"))
	require.Empty(t, r.Header().Get("retry-after-ms"))
	require.Equal(t, "stream", r.Body.String())
}
