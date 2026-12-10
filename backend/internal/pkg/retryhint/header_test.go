package retryhint

import (
	"math"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestStopPreservesResponseAndRefusesCommittedHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(r)
	c.Header("Retry-After", "60")
	require.True(t, Stop(c))
	require.Equal(t, "false", r.Header().Get("x-should-retry"))
	require.Equal(t, "60", r.Header().Get("Retry-After"))
	require.Equal(t, 0, r.Body.Len())
	r = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(r)
	c.String(200, "already streaming")
	require.False(t, Stop(c))
	ResetMilliseconds(c, 5)
	require.Empty(t, r.Header().Get("x-should-retry"))
	require.Empty(t, r.Header().Get("retry-after-ms"))
	require.Equal(t, "already streaming", r.Body.String())
	require.False(t, Stop(nil))
}

func TestResetMillisecondsChecksPositiveConversionOverflowAndExistingRetryAfter(t *testing.T) {
	for _, seconds := range []int64{-1, 0, math.MaxInt64/1000 + 1, math.MaxInt64} {
		r := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(r)
		ResetMilliseconds(c, seconds)
		require.Empty(t, r.Header().Get("retry-after-ms"))
	}
	r := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(r)
	c.Header("Retry-After", "7")
	ResetMilliseconds(c, 7)
	require.Equal(t, "7000", r.Header().Get("retry-after-ms"))
	require.Equal(t, "7", r.Header().Get("Retry-After"))
	ResetMilliseconds(nil, 7)
}
