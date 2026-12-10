package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/engagement"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// ProvideEngagementHandler serves the engagement and top-up forecasts to administrators only.
func ProvideEngagementHandler(svc *engagement.Service) *engagement.Handler {
	return engagement.NewHandler(svc, func(c *gin.Context) bool {
		role, ok := middleware2.GetUserRoleFromContext(c)
		return ok && role == "admin"
	})
}
