package handler

import (
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/town"
	"github.com/gin-gonic/gin"
)

// ProvideTownHandler serves 用量小镇 for the signed-in customer only.
func ProvideTownHandler(svc *town.Service) *town.Handler {
	return town.NewHandler(svc, func(c *gin.Context) (int64, bool) {
		subject, ok := middleware2.GetAuthSubjectFromContext(c)
		return subject.UserID, ok
	}, func(c *gin.Context) bool {
		role, ok := middleware2.GetUserRoleFromContext(c)
		return ok && role == "admin"
	})
}
