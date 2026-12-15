package harness

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// This probe also compiles with the exact baseline writer in a standalone
// private module. EXPECT_LEGACY_LEAKS is used only for that recorded reproduction.
func TestPrivateBoundaryReproduction(t *testing.T) {
	legacy := os.Getenv("EXPECT_LEGACY_LEAKS") == "1"
	t.Run("nested_body", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Header("Content-Type", "text/event-stream")
		w := &privacyWriter{ResponseWriter: c.Writer}
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"hello\",\"provider_specific_fields\":{\"balance\":\"PRIVATE_PROBE\"}}}]}\n\n"))
		w.finish()
		require.Equal(t, legacy, strings.Contains(rec.Body.String(), "PRIVATE_PROBE"))
	})
	t.Run("funding_status", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Status(402)
		w := &privacyWriter{ResponseWriter: c.Writer}
		_, _ = w.Write([]byte("PRIVATE_PROBE"))
		w.finish()
		if legacy {
			require.Equal(t, 402, rec.Code)
		} else {
			require.Equal(t, 503, rec.Code)
		}
	})
	t.Run("provider_headers", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Header("Content-Type", "application/json")
		c.Header("X-Request-Id", "PRIVATE_PROBE")
		c.Header("Access-Control-Expose-Headers", "PRIVATE_PROBE")
		w := &privacyWriter{ResponseWriter: c.Writer}
		_, _ = w.Write([]byte(`{"choices":[]}`))
		w.finish()
		require.Equal(t, legacy, strings.Contains(rec.Header().Get("X-Request-Id"), "PRIVATE_PROBE"))
		require.Equal(t, legacy, strings.Contains(rec.Header().Get("Access-Control-Expose-Headers"), "PRIVATE_PROBE"))
	})
	t.Run("ignored_overflow", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Header("Content-Type", "text/event-stream")
		w := &privacyWriter{ResponseWriter: c.Writer}
		_, _ = w.Write([]byte("data: " + strings.Repeat("x", 2<<20)))
		first := len(w.pending)
		_, _ = w.Write([]byte(strings.Repeat("x", 2<<20)))
		require.Equal(t, legacy, len(w.pending) > first)
		if !legacy {
			require.Empty(t, w.pending)
		}
	})
}
