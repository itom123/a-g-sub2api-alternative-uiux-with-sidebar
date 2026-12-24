package routes

import (
	"time"

	"github.com/Wei-Shaw/sub2api/internal/ipcheck"
	"github.com/Wei-Shaw/sub2api/internal/middleware"
	panel "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// RegisterIPCheckRoutes serves the home page's IP check (fork-owned, docs/fork/CUSTOMIZATIONS.md section 19): anyone may
// check the address they connect from, ten times a minute; no other address can be looked up.
func RegisterIPCheckRoutes(v1 *gin.RouterGroup, client *redis.Client, limiter *panel.PanelRateLimiter) {
	handler := ipcheck.Handler{Checker: ipcheck.New(nil, ipcheck.NewLists(nil)), ClientIP: panel.SecurityClientIP}
	limit := middleware.NewRateLimiter(client)
	perMinute := func(key string) gin.HandlerFunc {
		return limit.LimitWithOptions(key, 10, time.Minute, middleware.RateLimitOptions{FailureMode: middleware.RateLimitFailClose})
	}
	v1.GET("/ip-check", limiter.PublicIP(), perMinute("ip-check"), handler.Self)
	v1.GET("/ip-check/route", limiter.PublicIP(), perMinute("ip-check-route"), handler.Route)
}
