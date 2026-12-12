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
	"github.com/tidwall/gjson"
)

type globalReasoningEffortHandlerRepo struct{ *settingHandlerRepoStub }

func (r *globalReasoningEffortHandlerRepo) Set(_ context.Context, key, value string) error {
	r.values[key] = value
	return nil
}

func TestGlobalReasoningEffortSettingsAPI(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{service.SettingKeySiteName: "Existing name"})
	h.settingService = service.NewSettingService(&globalReasoningEffortHandlerRepo{repo}, nil)
	router := gin.New()
	router.GET("/settings/reasoning-effort", h.GetGlobalReasoningEffortSettings)
	router.PUT("/settings/reasoning-effort", h.UpdateGlobalReasoningEffortSettings)
	request := func(method, body string) *httptest.ResponseRecorder {
		t.Helper()
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/settings/reasoning-effort", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(rec, req)
		return rec
	}
	rec := request(http.MethodGet, "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.False(t, gjson.GetBytes(rec.Body.Bytes(), "data.enabled").Bool())
	rec = request(http.MethodPut, `{"enabled":true,"mappings":[{"from":"none","to":"low","model":"gpt-6","match_type":"prefix"},{"from":"none","to":"high","model":"gpt-6.2-sol","match_type":"exact"}]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	saved := repo.values[service.SettingKeyGlobalReasoningEffort]
	require.Equal(t, "low", gjson.Get(saved, "mappings.0.to").String())
	require.Equal(t, "high", gjson.Get(saved, "mappings.1.to").String())
	require.Equal(t, "Existing name", repo.values[service.SettingKeySiteName], "dedicated save cannot overwrite unrelated settings")
	for _, invalid := range []string{`{`, `{"enabled":true,"mappings":[{"from":"none","to":"invalid"}]}`} {
		rec = request(http.MethodPut, invalid)
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Equal(t, saved, repo.values[service.SettingKeyGlobalReasoningEffort])
	}
	rec = request(http.MethodGet, "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.True(t, gjson.GetBytes(rec.Body.Bytes(), "data.enabled").Bool())
	require.Equal(t, "low", gjson.GetBytes(rec.Body.Bytes(), "data.mappings.0.to").String())
}
