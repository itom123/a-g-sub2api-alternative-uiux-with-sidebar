//go:build unit

package handler

import (
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOriginModelRetryHintNeedsAuthoritativePersistentDiagnosis(t *testing.T) {
	for _, tc := range []struct {
		name      string
		diagnosis service.ModelAvailabilityDiagnosis
		stop      bool
	}{
		{"configuration", service.ModelAvailabilityDiagnosis{HasAccountsInPool: true, HasModelSupport: false}, true},
		{"temporary capacity", service.ModelAvailabilityDiagnosis{HasAccountsInPool: true, HasModelSupport: true, RetryAfterSeconds: 7}, false},
		{"empty pool", service.ModelAvailabilityDiagnosis{}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("POST", "/v1/messages", nil)
			classification := classifyNoAccountErrorFromGin(c, &fakeDiagnoser{resp: tc.diagnosis},
				&service.APIKey{GroupID: ptrInt64(1)}, "synthetic", "synthetic", service.PlatformAnthropic)
			require.Equal(t, tc.stop, classification.ModelNotFound)
			want := ""
			if tc.stop {
				want = "false"
			}
			require.Equal(t, want, w.Header().Get("x-should-retry"))
			if tc.diagnosis.RetryAfterSeconds > 0 {
				require.Equal(t, "7", w.Header().Get("Retry-After"))
			}
		})
	}
}

func TestOriginSystemOneRetryHintDoesNotAffectAllowedOrForcedRoutes(t *testing.T) {
	for _, platform := range []string{service.PlatformTypeSafe, service.PlatformAnthropic} {
		c, w := newTypeSafeGroupContext(t, "/v1/messages", `{}`, platform)
		blocked := rejectSystemOneOnlyPlatform(c, mustAPIKey(t, c), func(c *gin.Context, status int, _, message string) { c.String(status, message) })
		require.Equal(t, platform == service.PlatformTypeSafe, blocked)
		want := ""
		if blocked {
			want = "false"
		}
		require.Equal(t, want, w.Header().Get("x-should-retry"))
	}
}
