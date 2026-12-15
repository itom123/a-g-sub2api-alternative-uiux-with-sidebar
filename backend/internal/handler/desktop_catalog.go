package handler

import (
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/desktop"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *GatewayHandler) desktopCatalog(c *gin.Context, key *service.APIKey, platform string, employee harnessidentity.Identity, managed bool) {
	c.Header("Cache-Control", "private, no-store")
	c.Writer.Header().Del("ETag")
	value, _ := c.Get(service.DesktopCatalogScopeKey)
	scope, _ := value.(*service.DesktopCatalogScope)
	if c.Request.Method != http.MethodGet || c.FullPath() != "/v1/models" || c.Request.URL.RawQuery != "" ||
		!scope.Matches(key, platform) || desktop.IsDeviceRequest(c) == managed ||
		managed != (scope.EmployeeID != "") || managed && (scope.EmployeeID != employee.EmployeeID || scope.DeviceID != employee.DeviceID) {
		h.errorResponse(c, http.StatusForbidden, "permission_error", "DESKTOP_GROUP_DENIED")
		return
	}
	unavailable := func() {
		h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Desktop model discovery unavailable")
	}
	if h.gatewayService == nil || h.apiKeyService == nil {
		unavailable()
		return
	}
	ctx := c.Request.Context()
	info, err := h.apiKeyService.GetBillingGroupInfo(ctx, scope.GroupID, c.GetHeader("Accept-Language"))
	if err != nil || info == nil {
		unavailable()
		return
	}
	var pinned []byte
	if platform == service.PlatformOpenAI && key.Group.CodexModelsManifestConfig.Enabled {
		if h.openAIGatewayService == nil {
			unavailable()
			return
		}
		response, account, err := h.openAIGatewayService.FetchPinnedOpenAIModelsList(ctx, key.Group, h.maxAccountSwitches, "")
		if err != nil || account == nil || response == nil || response.NotModified {
			unavailable()
			return
		}
		setOpsSelectedAccount(c, account.ID, account.Platform)
		pinned, err = desktopPinnedCatalogue(response.Body, nil)
		if err != nil {
			unavailable()
			return
		}
	}
	var visibility *service.ProviderPricingVisibility
	if h.settingService != nil {
		if policy, err := h.settingService.GetProviderPricingVisibility(ctx); err == nil {
			visibility = &policy
		}
	}
	images := !managed && desktop.AllowsImageModels(c) || managed && employee.Images
	body, err := h.gatewayService.DesktopCatalog(ctx, h.openAIGatewayService, key, scope, info.Name, images, pinned, visibility, time.Now())
	if err != nil || ctx.Err() != nil {
		unavailable()
		return
	}
	c.Data(http.StatusOK, "application/json; charset=utf-8", body)
}
