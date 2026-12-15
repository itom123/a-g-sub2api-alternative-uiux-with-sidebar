package routes

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/desktop"
	panel "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestDesktopRegisteredCapabilitiesAndGateway(t *testing.T) {
	db := redis.NewClient(&redis.Options{Addr: miniredis.RunT(t).Addr(), MaxRetries: -1})
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	r := gin.New()
	var jwtCalls, gatewayCalls int
	jwt := func(c *gin.Context) {
		jwtCalls++
		c.AbortWithStatus(http.StatusUnauthorized)
	}
	audit := func(c *gin.Context) { t.Fatal("unauthenticated request reached audit") }
	legacy := func(c *gin.Context) {
		gatewayCalls++
		require.False(t, desktop.IsDeviceRequest(c))
		require.True(t, c.GetHeader("Authorization") == "Bearer ordinary" || c.GetHeader("X-Api-Key") == "ordinary")
		c.AbortWithStatus(http.StatusPaymentRequired)
	}
	gateway := RegisterDesktopRoutes(r.Group("/api/v1"), db, &service.APIKeyService{}, jwt, audit,
		nil, panel.NewPanelRateLimiter(db, nil), legacy, nil, nil, nil)
	r.GET("/v1/models", gin.HandlerFunc(gateway), func(c *gin.Context) { t.Fatal("request bypassed key middleware") })
	for _, tc := range []struct {
		method, path, header, value string
		status                      int
	}{
		{"GET", "/api/v1/desktop/capabilities", "", "", 200},
		{"POST", "/api/v1/desktop/catalog", "Authorization", "Bearer ordinary", 401},
		{"POST", "/api/v1/desktop/authorize", "Authorization", "Bearer ordinary", 401},
		{"POST", "/api/v1/desktop/token", "", "", 400},
		{"POST", "/api/v1/desktop/revoke", "", "", 204},
		{"GET", "/v1/models", "Authorization", "Bearer ordinary", 402},
		{"GET", "/v1/models", "X-Api-Key", "ordinary", 402},
		{"GET", "/v1/models", "Authorization", "Bearer agd1.invalid", 401},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		if tc.header != "" {
			req.Header.Set(tc.header, tc.value)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, tc.status, w.Code, tc.path)
		if strings.HasPrefix(tc.path, "/api/v1/desktop/") {
			require.Contains(t, w.Header().Get("Cache-Control"), "no-store", tc.path)
		}
		if tc.status == 200 {
			require.JSONEq(t, `{"version":1,"pkce":"S256","wallets":true,"image_generation":true}`, w.Body.String())
		}
	}
	require.Equal(t, 2, jwtCalls)
	require.Equal(t, 2, gatewayCalls)
}
