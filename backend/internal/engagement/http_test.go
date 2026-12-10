package engagement

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func serve(t *testing.T, h *Handler, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	h.RegisterAdmin(r.Group("/admin/engagement"))
	w := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, nil)
	r.ServeHTTP(w, req)
	return w
}

// The handler checks the role itself and never caches what it serves.
func TestHandlerServesAdministratorsOnly(t *testing.T) {
	svc := NewService(nil)
	notAdmin := NewHandler(svc, func(*gin.Context) bool { return false })
	for _, route := range [][2]string{{"GET", "/admin/engagement/overview"}, {"POST", "/admin/engagement/refresh"}, {"GET", "/admin/engagement/customers/3"}} {
		w := serve(t, notAdmin, route[0], route[1])
		require.Equal(t, http.StatusForbidden, w.Code, route[1])
		require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	}
	missing := NewHandler(svc, nil)
	require.Equal(t, http.StatusForbidden, serve(t, missing, "GET", "/admin/engagement/overview").Code)
}

// Switched off (no database here), the page says so rather than failing.
func TestHandlerSaysWhenSwitchedOff(t *testing.T) {
	svc := NewService(nil)
	require.False(t, svc.Enabled())
	svc.Start()
	svc.Stop()
	admin := NewHandler(svc, func(*gin.Context) bool { return true })
	require.Equal(t, http.StatusServiceUnavailable, serve(t, admin, "GET", "/admin/engagement/overview").Code)
	require.Equal(t, http.StatusServiceUnavailable, serve(t, admin, "POST", "/admin/engagement/refresh").Code)
	require.Equal(t, http.StatusBadRequest, serve(t, admin, "GET", "/admin/engagement/customers/x").Code)
	require.Equal(t, http.StatusServiceUnavailable, serve(t, admin, "GET", "/admin/engagement/customers/3").Code)
}
