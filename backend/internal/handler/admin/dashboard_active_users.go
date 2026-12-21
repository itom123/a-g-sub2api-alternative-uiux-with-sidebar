package admin

import (
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// GetActiveUsers lists the users with a call in the last five minutes (the users "using AG_>" now).
// GET /api/v1/admin/dashboard/active-users
func (h *DashboardHandler) GetActiveUsers(c *gin.Context) {
	users, err := h.dashboardService.ListActiveUsers(c.Request.Context(), service.ActiveUserWindow)
	if err != nil {
		response.Error(c, 500, "Failed to list active users")
		return
	}
	response.Success(c, gin.H{
		"window_seconds": int(service.ActiveUserWindow / time.Second),
		"users":          users,
	})
}
