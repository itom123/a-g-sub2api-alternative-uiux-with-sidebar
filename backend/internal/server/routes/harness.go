package routes

import (
	"github.com/Wei-Shaw/sub2api/internal/harness"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func RegisterManagedHarnessRoutes(v1 *gin.RouterGroup, b *harness.Broker, jwt middleware.JWTAuthMiddleware,
	audit middleware.AuditLogMiddleware, stepup middleware.StepUpAuthMiddleware, settings *service.SettingService,
	limits *middleware.PanelRateLimiter, gateway middleware.APIKeyAuthMiddleware, catalog harness.Catalog) middleware.APIKeyAuthMiddleware {
	if b == nil {
		return gateway
	}
	group := v1.Group("/harness/managed/v1", func(c *gin.Context) { c.Header("Cache-Control", "private, no-store"); c.Next() })
	group.GET("/capabilities", limits.PublicIP(), b.Capabilities)
	owner := group.Group("/owner", gin.HandlerFunc(jwt), func(c *gin.Context) { c.Set("auth_method", service.AuditAuthMethodJWT); c.Next() }, middleware.BackendModeUserGuard(settings), limits.Global(), gin.HandlerFunc(audit))
	owner.GET("/:operation", b.OwnerHTTP)
	owner.POST("/:operation", b.RequireOwnerWrite, gin.HandlerFunc(stepup), b.OwnerHTTP)
	owner.POST("/:operation/:id", b.RequireOwnerWrite, gin.HandlerFunc(stepup), b.OwnerHTTP)
	device := group.Group("/device", limits.PublicIP())
	device.POST("/:operation", func(c *gin.Context) { b.DeviceHTTP(c, catalog) })
	device.GET("/:operation", func(c *gin.Context) { b.DeviceHTTP(c, catalog) })
	return b.Gateway(gateway)
}
