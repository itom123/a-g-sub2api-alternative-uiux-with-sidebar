package routes

import (
	"time"

	"github.com/Wei-Shaw/sub2api/internal/desktop"
	"github.com/Wei-Shaw/sub2api/internal/middleware"
	panel "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// Only the browser consent flow accepts a web session. Desktop tokens are
// not panel credentials, even when the browser account is an administrator.
func RegisterDesktopRoutes(v1 *gin.RouterGroup, db *redis.Client, keys *service.APIKeyService,
	jwt panel.JWTAuthMiddleware, audit panel.AuditLogMiddleware, settings *service.SettingService, limits *panel.PanelRateLimiter,
	gateway panel.APIKeyAuthMiddleware, catalog desktop.Catalog, devices *desktop.Devices, deliveryStore *desktop.DeliveryStore) panel.APIKeyAuthMiddleware {
	if db == nil || keys == nil {
		return gateway
	}
	b := desktop.New(db, keys).WithDevices(devices)
	if deliveryStore != nil {
		b.WithDeliveryStore(deliveryStore)
		deliveryStore.Start(b)
	}
	group := v1.Group("/desktop", func(c *gin.Context) { c.Header("Cache-Control", "private, no-store"); c.Next() })
	rate := middleware.NewRateLimiter(db)
	budget := middleware.RateLimitOptions{FailureMode: middleware.RateLimitFailClose, IPv6PrefixBits: 64}
	group.GET("/capabilities", limits.PublicIP(), func(c *gin.Context) {
		capabilities := gin.H{"version": 1, "pkce": "S256", "wallets": true, "image_generation": true}
		if devices != nil {
			capabilities["device_keys"] = true
		}
		if b.DeliveryReady(c.Request.Context()) {
			capabilities["delivery_receipts_v1"] = true
			capabilities["delivery_ack_timeout_seconds"] = 300
		}
		c.JSON(200, capabilities)
	})
	group.POST("/catalog", gin.HandlerFunc(jwt), panel.BackendModeUserGuard(settings), limits.Global(),
		rate.LimitWithOptions("desktop-catalog", 60, time.Minute, budget), b.CheckCatalog(catalog))
	group.POST("/authorize", gin.HandlerFunc(jwt), panel.BackendModeUserGuard(settings), limits.Global(), gin.HandlerFunc(audit),
		rate.LimitWithOptions("desktop-consent", 20, time.Minute, budget), b.Authorize)
	group.POST("/token", rate.LimitWithOptions("desktop-token", 60, time.Minute, budget), b.Token)
	group.POST("/revoke", rate.LimitWithOptions("desktop-revoke", 60, time.Minute, budget), b.Revoke)
	if devices != nil {
		group.GET("/device", rate.LimitWithOptions("desktop-device", 60, time.Minute, budget), b.Device)
		group.PUT("/device", rate.LimitWithOptions("desktop-device-edit", 20, time.Minute, budget), b.Device)
	}
	group.POST("/delivery/v1/:operation", rate.LimitWithOptions("desktop-delivery", 60, time.Minute, budget), b.DeliveryHTTP)
	return b.Gateway(gateway)
}
