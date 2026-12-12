package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type globalEffortSettingsRepo struct {
	service.SettingRepository
	raw string
}

func (s *globalEffortSettingsRepo) GetValue(context.Context, string) (string, error) {
	return s.raw, nil
}

func TestGlobalReasoningEffortMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, test := range []struct {
		raw    string
		status int
		count  int
	}{
		{`{"enabled":true,"mappings":[{"from":"none","to":"deny"}]}`, http.StatusOK, 1},
		{`{"enabled":false,"mappings":[]}`, http.StatusOK, 0},
		{`{`, http.StatusServiceUnavailable, 0},
	} {
		router := gin.New()
		router.Use(GlobalReasoningEffortPolicy(service.NewSettingService(&globalEffortSettingsRepo{raw: test.raw}, nil)))
		called := false
		router.GET("/", func(c *gin.Context) {
			called = true
			rules := service.InheritGlobalReasoningEffortMappings(c.Request.Context(), nil)
			require.Len(t, rules, test.count)
			c.Status(http.StatusOK)
		})
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
		require.Equal(t, test.status, rec.Code)
		require.Equal(t, test.status == http.StatusOK, called)
	}
}
