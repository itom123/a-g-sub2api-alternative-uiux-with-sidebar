package admin

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestDeviceSlotsReturnsOnlySortedNames(t *testing.T) {
	cfg := &config.Config{}
	h := &AccountHandler{cfg: cfg}
	for _, want := range []string{`[]`, `["alpha","beta"]`} {
		rec := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(rec)
		h.DeviceSlots(ctx)
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, want, gjson.Get(rec.Body.String(), "data").Raw)
		require.NotContains(t, rec.Body.String(), "private-field")
		cfg.Gateway.DeviceSlots.Slots = map[string]config.DeviceSlotConfig{
			"beta": {DeviceID: "private-field"}, "alpha": {UserAgent: "private-field"},
		}
	}
}
