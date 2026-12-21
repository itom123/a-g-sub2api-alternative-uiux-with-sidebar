package admin

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestSettingHandler_AffiliateRechargeLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name   string
		body   string
		status int
		want   string
	}{
		{"save three", `{"affiliate_rebate_recharge_limit":3}`, http.StatusOK, "3"},
		{"save five", `{"affiliate_rebate_recharge_limit":5}`, http.StatusOK, "5"},
		{"old client preserves five", `{}`, http.StatusOK, "5"},
		{"zero cannot disable cap", `{"affiliate_rebate_recharge_limit":0}`, http.StatusBadRequest, "5"},
		{"unsupported limit rejected", `{"affiliate_rebate_recharge_limit":100}`, http.StatusBadRequest, "5"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &settingHandlerRepoStub{values: map[string]string{service.SettingKeyAffiliateRebateRechargeLimit: "5"}}
			svc := service.NewSettingService(repo, &config.Config{})
			handler := NewSettingHandler(svc, nil, nil, nil, nil, nil, nil)
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest(http.MethodPut, "/api/v1/admin/settings", bytes.NewBufferString(tc.body))
			c.Request.Header.Set("Content-Type", "application/json")
			handler.UpdateSettings(c)
			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			require.Equal(t, tc.want, repo.values[service.SettingKeyAffiliateRebateRechargeLimit])
			if tc.status == http.StatusOK {
				var body struct {
					Data struct {
						Limit int `json:"affiliate_rebate_recharge_limit"`
					} `json:"data"`
				}
				require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
				require.Equal(t, int(tc.want[0]-'0'), body.Data.Limit)
			}
		})
	}
}
