package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

const fixtureEdgeID = "110e8400-e29b-11d4-a716-446655440000"

func TestEdgeIDTrustsOnlyImmediatePeerAndSingleCanonicalUUID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name, peer      string
		trusted, values []string
		accepted        bool
	}{
		{"loopback", "127.0.0.1:1234", nil, []string{fixtureEdgeID}, true},
		{"ipv6-loopback", "[::1]:1234", nil, []string{fixtureEdgeID}, true},
		{"mapped-loopback", "[::ffff:127.0.0.1]:1234", nil, []string{fixtureEdgeID}, true},
		{"explicit-ip", "192.0.2.7:1234", []string{"192.0.2.7"}, []string{fixtureEdgeID}, true},
		{"explicit-cidr", "192.0.2.7:1234", []string{"192.0.2.0/24"}, []string{fixtureEdgeID}, true},
		{"ipv6-cidr", "[2001:db8::7]:1234", []string{"2001:db8::/32"}, []string{fixtureEdgeID}, true},
		{"untrusted-forged-forwarding", "192.0.2.7:1234", nil, []string{fixtureEdgeID}, false},
		{"outside-cidr", "198.51.100.7:1234", []string{"192.0.2.0/24"}, []string{fixtureEdgeID}, false},
		{"bad-trust-list", "192.0.2.7:1234", []string{"192.0.2.0/24", "invalid"}, []string{fixtureEdgeID}, false},
		{"bad-peer", "127.0.0.1", nil, []string{fixtureEdgeID}, false},
		{"multiple", "127.0.0.1:1234", nil, []string{fixtureEdgeID, fixtureEdgeID}, false},
		{"comma-list", "127.0.0.1:1234", nil, []string{fixtureEdgeID + "," + fixtureEdgeID}, false},
		{"missing", "127.0.0.1:1234", nil, nil, false},
		{"arbitrary-text", "127.0.0.1:1234", nil, []string{"client-forged"}, false},
		{"overlong", "127.0.0.1:1234", nil, []string{strings.Repeat("a", 4096)}, false},
		{"urn", "127.0.0.1:1234", nil, []string{"urn:uuid:" + fixtureEdgeID}, false},
		{"nil-uuid", "127.0.0.1:1234", nil, []string{"00000000-0000-0000-0000-000000000000"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := gin.New()
			r.Use(EdgeID(tc.trusted), RequestLogger())
			r.POST("/t", func(c *gin.Context) {
				id, _ := c.Request.Context().Value(ctxkey.EdgeID).(string)
				expected := ""
				if tc.accepted {
					expected = fixtureEdgeID
				}
				require.Equal(t, expected, id)
				require.Equal(t, expected, c.GetHeader(edgeIDHeader))
				c.JSON(http.StatusBadRequest, gin.H{"error": gin.H{"message": "fixture", "code": "invalid_request"}})
			})
			request := httptest.NewRequest(http.MethodPost, "/t", nil)
			request.RemoteAddr = tc.peer
			request.Header[http.CanonicalHeaderKey(edgeIDHeader)] = tc.values
			request.Header.Set("X-Forwarded-For", "127.0.0.1")
			request.Header.Set("X-Real-IP", "127.0.0.1")
			response := httptest.NewRecorder()
			r.ServeHTTP(response, request)
			require.Equal(t, http.StatusBadRequest, response.Code)
			var body map[string]any
			require.NoError(t, json.Unmarshal(response.Body.Bytes(), &body))
			require.NotEmpty(t, response.Header().Get(requestIDHeader))
			require.NotEqual(t, fixtureEdgeID, response.Header().Get(requestIDHeader))
			require.NotContains(t, body, "request_id")
			require.NotContains(t, body, "ag_edge_id")
			expected := ""
			if tc.accepted {
				expected = fixtureEdgeID
			}
			require.Equal(t, expected, response.Header().Get(edgeIDHeader))
		})
	}
}

func TestEdgeIDAppearsInAccessAndBodyFailureLogs(t *testing.T) {
	gin.SetMode(gin.TestMode)
	sink := initMiddlewareTestLogger(t)
	r := gin.New()
	r.Use(EdgeID(nil), RequestLogger(), Logger())
	r.POST("/t", func(c *gin.Context) { AbortWithRequestBodyReadFailure(c, "fixture", context.DeadlineExceeded) })
	request := httptest.NewRequest(http.MethodPost, "/t", nil)
	request.RemoteAddr = "127.0.0.1:1234"
	request.Header.Set(edgeIDHeader, fixtureEdgeID)
	r.ServeHTTP(httptest.NewRecorder(), request)
	found := map[string]bool{}
	for _, event := range sink.list() {
		if event.Message == "http request completed" || event.Message == "read request body failed" {
			require.Equal(t, fixtureEdgeID, event.Fields["edge_id"])
			require.NotEmpty(t, event.Fields["request_id"])
			found[event.Message] = true
		}
	}
	require.True(t, found["http request completed"])
	require.True(t, found["read request body failed"])
}

func TestEdgeIDResponseHeaderOnceForSuccessErrorAndStream(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, status := range []int{http.StatusOK, http.StatusBadRequest, http.StatusServiceUnavailable} {
		r := gin.New()
		r.Use(EdgeID(nil), RequestLogger())
		r.GET("/t", func(c *gin.Context) { c.String(status, "fixture") })
		request := httptest.NewRequest(http.MethodGet, "/t", nil)
		request.RemoteAddr = "127.0.0.1:1234"
		request.Header.Set(edgeIDHeader, fixtureEdgeID)
		response := httptest.NewRecorder()
		r.ServeHTTP(response, request)
		require.Equal(t, []string{fixtureEdgeID}, response.Header().Values(edgeIDHeader))
		require.Equal(t, status, response.Code)
		require.Equal(t, "fixture", response.Body.String())
	}
	r := gin.New()
	r.Use(EdgeID(nil), RequestLogger())
	r.GET("/t", func(c *gin.Context) {
		c.Header("Content-Type", "text/event-stream")
		_, _ = c.Writer.Write([]byte("data: fixture\n\n"))
		c.Writer.Flush()
	})
	request := httptest.NewRequest(http.MethodGet, "/t", nil)
	request.RemoteAddr = "127.0.0.1:1234"
	request.Header.Set(edgeIDHeader, fixtureEdgeID)
	response := httptest.NewRecorder()
	r.ServeHTTP(response, request)
	require.Equal(t, []string{fixtureEdgeID}, response.Header().Values(edgeIDHeader))
	require.Equal(t, "data: fixture\n\n", response.Body.String())
}
