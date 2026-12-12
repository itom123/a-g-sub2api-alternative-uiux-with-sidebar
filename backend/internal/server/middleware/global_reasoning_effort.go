package middleware

import (
	"context"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func GlobalReasoningEffortPolicy(settings *service.SettingService) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
		policy, err := settings.GetGlobalReasoningEffortSettings(ctx)
		cancel()
		if err != nil {
			// Do not silently bypass configured deny rules when storage is unavailable.
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": gin.H{
				"type": "api_error", "message": "Reasoning effort policy is temporarily unavailable",
			}})
			return
		}
		c.Request = c.Request.WithContext(service.WithGlobalReasoningEffortSettings(c.Request.Context(), policy))
		c.Next()
	}
}
