package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestCORSBrowserModelCatalog(t *testing.T) {
	for _, path := range []string{"/v1/models", "/v1/models?client_version=ccswitch-import", "/antigravity/v1/models"} {
		for _, origins := range [][]string{nil, {"https://portal.example"}, {"*"}} {
			t.Run(path, func(t *testing.T) {
				r := gin.New()
				r.Use(CORS(config.CORSConfig{AllowedOrigins: origins, AllowCredentials: true}))
				r.Use(func(c *gin.Context) {
					if c.GetHeader("Authorization") != "Bearer catalog-test-key" {
						c.AbortWithStatus(http.StatusUnauthorized)
						return
					}
					c.Next()
				})
				r.GET("/v1/models", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"data": []any{}}) })
				r.GET("/antigravity/v1/models", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"data": []any{}}) })
				for _, tc := range []struct {
					method, auth string
					status       int
				}{
					{http.MethodOptions, "", http.StatusNoContent},
					{http.MethodGet, "", http.StatusUnauthorized},
					{http.MethodGet, "Bearer catalog-test-key", http.StatusOK},
				} {
					w := httptest.NewRecorder()
					req := httptest.NewRequest(tc.method, path, nil)
					req.Header.Set("Origin", "https://regional-portal.example")
					req.Header.Set("Authorization", tc.auth)
					if tc.method == http.MethodOptions {
						req.Header.Set("Access-Control-Request-Method", http.MethodGet)
						req.Header.Set("Access-Control-Request-Headers", "authorization,cache-control,pragma")
					}
					r.ServeHTTP(w, req)
					require.Equal(t, tc.status, w.Code)
					require.Equal(t, "*", w.Header().Get("Access-Control-Allow-Origin"))
					require.Empty(t, w.Header().Get("Access-Control-Allow-Credentials"))
					require.Equal(t, "GET, OPTIONS", w.Header().Get("Access-Control-Allow-Methods"))
					require.Equal(t, "Authorization, Cache-Control, Pragma", w.Header().Get("Access-Control-Allow-Headers"))
				}
			})
		}
	}
}

func TestCORSBrowserModelCatalogScope(t *testing.T) {
	for _, path := range []string{
		"/api/v1/keys/1", "/api/v1/user/profile", "/v1/messages", "/v1/responses",
		"/v1/models/", "/v1/models/private", "/v1/%6dodels", "/antigravity/v1/models/",
	} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodOptions, path, nil)
		c.Request.Header.Set("Origin", "https://regional-portal.example")
		c.Request.Header.Set("Access-Control-Request-Method", http.MethodGet)
		CORS(config.CORSConfig{})(c)
		require.Equal(t, http.StatusForbidden, w.Code, path)
		require.Empty(t, w.Header().Get("Access-Control-Allow-Origin"), path)
	}
	for _, method := range []string{"", http.MethodPost, http.MethodDelete} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodOptions, "/v1/models", nil)
		c.Request.Header.Set("Origin", "https://regional-portal.example")
		c.Request.Header.Set("Access-Control-Request-Method", method)
		CORS(config.CORSConfig{})(c)
		require.Equal(t, http.StatusForbidden, w.Code, method)
		require.Empty(t, w.Header().Get("Access-Control-Allow-Origin"), method)
	}
}
