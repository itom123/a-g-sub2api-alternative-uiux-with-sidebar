//go:build unit

package routes

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
)

// Extensions accept the ordinary AG login session. No feature-specific login
// or second administrator password is involved; revoked sessions fail closed.
func TestGlaudAccountSessions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	mr := miniredis.RunT(t)
	cache := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = cache.Close() })
	cfg := &config.Config{JWT: config.JWTConfig{Secret: "only-a-fixture", ExpireHour: 1, RefreshTokenExpireDays: 7}}
	auth := service.NewAuthService(nil, nil, nil, repository.NewRefreshTokenCache(cache), cfg, nil, nil, nil, nil, nil, nil, nil, nil)
	h := handler.NewGlaudSessionHandler(handler.NewAuthHandler(cfg, auth, nil, nil, nil, nil, nil, nil))
	for _, role := range []string{service.RoleUser, service.RoleAdmin} {
		u := &service.User{ID: 29, Email: "fixture@example.test", Role: role, Status: service.StatusActive}
		pair, err := auth.GenerateTokenPair(context.Background(), u, uuid.NewString())
		require.NoError(t, err)
		claims, err := auth.ValidateToken(pair.AccessToken)
		require.NoError(t, err)
		router := gin.New()
		router.Use(func(c *gin.Context) {
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 29})
			c.Set(middleware.ContextKeySessionID, claims.SessionID)
		})
		router.GET("/private", h.RequireBrowserSession, func(c *gin.Context) { c.Status(204) })
		call := func() int {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest("GET", "/private", nil))
			return rec.Code
		}
		require.Equal(t, 204, call())
		require.NoError(t, auth.RevokeRefreshToken(context.Background(), pair.RefreshToken))
		require.Equal(t, 401, call())
	}
}
