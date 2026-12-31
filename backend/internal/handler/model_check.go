package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/modelcheck"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// ProvideModelCheckHandler serves the weekly model check. Customers get an answer only while the page's switch is on.
func ProvideModelCheckHandler(svc *modelcheck.Service) *modelcheck.Handler {
	return modelcheck.NewHandler(svc, func(c *gin.Context) bool {
		role, ok := middleware2.GetUserRoleFromContext(c)
		return ok && role == "admin"
	})
}
