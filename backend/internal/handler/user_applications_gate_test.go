//go:build unit

package handler

import (
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestRequireApplicationsAPIKey(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		user       *service.User
		wantStatus int
	}{
		{name: "disabled user is denied", user: &service.User{ID: 1}, wantStatus: 403},
		{name: "enabled user proceeds", user: &service.User{ID: 1, ApplicationsEnabled: true}, wantStatus: 204},
		{name: "admin proceeds", user: &service.User{ID: 1, Role: service.RoleAdmin}, wantStatus: 204},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := gin.New()
			r.Use(func(c *gin.Context) {
				c.Set(string(middleware.ContextKeyAPIKey), &service.APIKey{
					ID: 1,
					UserID: tt.user.ID,
					User: tt.user,
				})
				c.Next()
			})
			r.GET("/v1/images/batches", (&UserHandler{}).RequireApplicationsAPIKey, func(c *gin.Context) {
				c.Status(204)
			})

			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest("GET", "/v1/images/batches", nil))
			require.Equal(t, tt.wantStatus, w.Code)
		})
	}
}
