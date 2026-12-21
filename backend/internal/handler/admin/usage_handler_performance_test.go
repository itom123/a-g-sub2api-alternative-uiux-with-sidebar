package admin

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// The speed snapshot shares the Stats filters and rejects a basis or bucket it does not know before any query runs.
func TestUsagePerformanceRejectsUnknownParameters(t *testing.T) {
	gin.SetMode(gin.TestMode)
	handler := &UsageHandler{}
	for _, query := range []string{
		"model_source=billing",
		"granularity=minute",
		"user_id=abc",
		"start_date=2026-13-01&end_date=2026-12-07",
	} {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/admin/usage/performance?"+query, nil)
		handler.Performance(c)
		require.Equal(t, http.StatusBadRequest, recorder.Code, query)
	}
}
