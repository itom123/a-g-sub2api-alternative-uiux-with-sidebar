package routes

import (
	"time"

	"github.com/Wei-Shaw/sub2api/internal/arcade"
	"github.com/Wei-Shaw/sub2api/internal/middleware"
	panel "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

func RegisterArcadeRoutes(v1 *gin.RouterGroup, client *redis.Client, secret string, auth panel.OptionalJWTAuthMiddleware, limiter *panel.PanelRateLimiter) {
	b := arcade.Board{Redis: client, IdentityKey: []byte(secret), AccountID: func(c *gin.Context) (int64, bool) {
		user, ok := panel.GetAuthSubjectFromContext(c)
		return user.UserID, ok
	}}
	group := v1.Group("/arcade", limiter.PublicIP(), gin.HandlerFunc(auth), func(c *gin.Context) { c.Header("Cache-Control", "private, no-store"); c.Next() })
	group.GET("/rankings", b.Rankings)
	limit := middleware.NewRateLimiter(client)
	group.PUT("/alias", limit.LimitWithOptions("arcade-alias", 20, time.Minute, middleware.RateLimitOptions{FailureMode: middleware.RateLimitFailClose}), b.SetAlias)
	group.POST("/runs", limit.LimitWithOptions("arcade-start", 20, time.Minute, middleware.RateLimitOptions{FailureMode: middleware.RateLimitFailClose}), b.Start)
	group.POST("/scores", limit.LimitWithOptions("arcade-finish", 40, time.Minute, middleware.RateLimitOptions{FailureMode: middleware.RateLimitFailClose}), b.Finish)
}
