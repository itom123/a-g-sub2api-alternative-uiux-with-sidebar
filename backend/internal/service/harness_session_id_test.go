package service

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestHarnessUsageIdentityCannotBeForgedBySessionHeaders(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	c.Request.Header.Set("X-Session-Id", "harness-v1/other-employee/other-computer")
	require.Empty(t, ExtractClientSessionID(c))
	c.Request.Header.Set("X-Session-Id", "ordinary-conversation")
	require.Equal(t, "ordinary-conversation", ExtractClientSessionID(c))
	c.Request = c.Request.WithContext(harnessidentity.With(c.Request.Context(), "fixture-employee", "fixture-computer"))
	require.Equal(t, "harness-v1/fixture-employee/fixture-computer", ExtractClientSessionID(c))
}
