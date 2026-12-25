//go:build unit

package routes

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/handler"
	adminhandler "github.com/Wei-Shaw/sub2api/internal/handler/admin"
	"github.com/Wei-Shaw/sub2api/internal/pkg/adminaccess"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestChannelPricingCatalogKeepsAdminAuthorizationBoundary(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name   string
		policy *adminaccess.Policy
		status int
	}{
		{name: "anonymous", status: http.StatusUnauthorized},
		{name: "restricted-model-reader", policy: &adminaccess.Policy{GlobalPermissions: []string{"models.defaults.read"}}, status: http.StatusForbidden},
		{name: "full-admin", policy: &adminaccess.Policy{FullAccess: true}, status: http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			settings := service.NewSettingService(nil, nil)
			settings.SetScopedAdminKeyRepository(&scopedRouteKeys{})
			key := ""
			if tc.policy != nil {
				var err error
				key, _, err = settings.CreateScopedAdminKey(context.Background(), service.ScopedAdminKeyInput{
					Name: "reference catalog", Enabled: true, ConfirmFullAccess: tc.policy.FullAccess, Policy: *tc.policy,
				}, 9)
				require.NoError(t, err)
			}
			auth := middleware.NewAdminAuthMiddleware(nil, service.NewUserService(&scopedRouteUsers{}, nil, nil, nil), settings, nil)
			r := gin.New()
			admin := r.Group("/api/v1/admin", gin.HandlerFunc(auth))
			registerChannelRoutes(admin, &handler.Handlers{Admin: &handler.AdminHandlers{
				Channel: adminhandler.NewChannelHandler(nil, service.NewBillingService(nil, nil), nil),
			}})
			req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/channels/pricing/catalog?platform=openai&search=gpt-6.2-sol", nil)
			if key != "" {
				req.Header.Set("x-api-key", key)
			}
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			require.Equal(t, tc.status, w.Code, w.Body.String())
			if tc.status == http.StatusOK {
				require.Contains(t, w.Body.String(), `"model":"gpt-6.2-sol"`)
				require.Contains(t, w.Body.String(), `"found":true`)
			}
		})
	}
}

func TestPricingBoardKeepsAdminAuthorizationBoundary(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name   string
		policy *adminaccess.Policy
		status int
	}{
		{"anonymous", nil, http.StatusUnauthorized},
		{"model-reader", &adminaccess.Policy{GlobalPermissions: []string{"models.defaults.read"}}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			settings := service.NewSettingService(nil, nil)
			settings.SetScopedAdminKeyRepository(&scopedRouteKeys{})
			key := ""
			if tc.policy != nil {
				var err error
				key, _, err = settings.CreateScopedAdminKey(context.Background(), service.ScopedAdminKeyInput{Name: "board", Enabled: true, Policy: *tc.policy}, 9)
				require.NoError(t, err)
			}
			r := gin.New()
			admin := r.Group("/api/v1/admin", gin.HandlerFunc(middleware.NewAdminAuthMiddleware(nil, service.NewUserService(&scopedRouteUsers{}, nil, nil, nil), settings, nil)))
			registerChannelRoutes(admin, &handler.Handlers{Admin: &handler.AdminHandlers{Channel: adminhandler.NewChannelHandler(nil, service.NewBillingService(nil, nil), nil)}})
			req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/channels/pricing/board", nil)
			if key != "" {
				req.Header.Set("x-api-key", key)
			}
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			require.Equal(t, tc.status, w.Code, w.Body.String())
		})
	}
}

func TestProviderPricingVisibilityKeepsAdminAuthorizationBoundary(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, method := range []string{http.MethodGet, http.MethodPut} {
		for _, tc := range []struct {
			name   string
			policy *adminaccess.Policy
			status int
		}{
			{"anonymous", nil, http.StatusUnauthorized},
			{"model-reader", &adminaccess.Policy{GlobalPermissions: []string{"models.defaults.read"}}, http.StatusForbidden},
			{"full-admin", &adminaccess.Policy{FullAccess: true}, http.StatusOK},
		} {
			t.Run(method+"/"+tc.name, func(t *testing.T) {
				settings := service.NewSettingService(nil, nil)
				settings.SetScopedAdminKeyRepository(&scopedRouteKeys{})
				key := ""
				if tc.policy != nil {
					var err error
					key, _, err = settings.CreateScopedAdminKey(context.Background(), service.ScopedAdminKeyInput{Name: "price disclosure", Enabled: true, ConfirmFullAccess: tc.policy.FullAccess, Policy: *tc.policy}, 9)
					require.NoError(t, err)
				}
				auth := middleware.NewAdminAuthMiddleware(nil, service.NewUserService(&scopedRouteUsers{}, nil, nil, nil), settings, nil)
				r := gin.New()
				r.Handle(method, "/api/v1/admin/settings/pricing-visibility", gin.HandlerFunc(auth), func(c *gin.Context) { c.Status(http.StatusOK) })
				req := httptest.NewRequest(method, "/api/v1/admin/settings/pricing-visibility", nil)
				if key != "" {
					req.Header.Set("x-api-key", key)
				}
				w := httptest.NewRecorder()
				r.ServeHTTP(w, req)
				require.Equal(t, tc.status, w.Code, w.Body.String())
			})
		}
	}
}
