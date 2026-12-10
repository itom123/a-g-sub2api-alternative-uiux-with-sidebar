//go:build unit

package admin

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type pricingVisibilityRepo struct {
	service.SettingRepository
	values map[string]string
	writes int
}

func (r *pricingVisibilityRepo) GetMultiple(context.Context, []string) (map[string]string, error) {
	return r.values, nil
}
func (r *pricingVisibilityRepo) Set(_ context.Context, key, value string) error {
	r.values[key] = value
	r.writes++
	return nil
}
func TestProviderPricingVisibilityAdminRoundTrip(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &pricingVisibilityRepo{values: map[string]string{"model_pricing": "unchanged"}}
	h := &SettingHandler{settingService: service.NewSettingService(repo, nil)}
	router := gin.New()
	router.GET("/policy", h.GetProviderPricingVisibility)
	router.PUT("/policy", h.UpdateProviderPricingVisibility)
	send := func(method, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/policy", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)
		return w
	}
	require.Equal(t, http.StatusOK, send("GET", "").Code)
	require.Zero(t, repo.writes)
	require.Equal(t, http.StatusBadRequest, send("PUT", `{"provider":"openai"}`).Code)
	require.Zero(t, repo.writes)
	require.Equal(t, http.StatusBadRequest, send("PUT", `{"provider":"unknown","visible":false}`).Code)
	require.Zero(t, repo.writes)
	result := send("PUT", `{"provider":"openai","visible":false}`)
	require.Equal(t, http.StatusOK, result.Code, result.Body.String())
	require.Equal(t, 1, repo.writes)
	result = send("GET", "")
	require.Contains(t, result.Body.String(), `"hidden_providers":["openai"]`)
	require.Contains(t, result.Body.String(), `"id":"openai","visible":false`)
	require.Equal(t, "no-store", result.Header().Get("Cache-Control"))
	require.Equal(t, http.StatusOK, send("PUT", `{"provider":"openai","visible":true}`).Code)
	require.Contains(t, send("GET", "").Body.String(), `"hidden_providers":[]`)
	require.Equal(t, "unchanged", repo.values["model_pricing"])
}
func TestModelDefaultPricingPreviewUsesFullReadOnlyReference(t *testing.T) {
	h := referenceCatalogHandler(t)
	router := gin.New()
	router.GET("/price", h.GetModelDefaultPricing)
	for _, tc := range []struct{ model, want string }{{"reference-alpha", `"cache_write_12h_price":0`}, {"reference-image", `"billing_mode":"image"`}} {
		t.Run(tc.model, func(t *testing.T) {
			w := httptest.NewRecorder()
			router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/price?model="+tc.model, nil))
			require.Equal(t, http.StatusOK, w.Code)
			require.Contains(t, w.Body.String(), `"found":true`)
			require.Contains(t, w.Body.String(), tc.want)
			require.Contains(t, w.Body.String(), `"source_updated_at":`)
		})
	}
}
