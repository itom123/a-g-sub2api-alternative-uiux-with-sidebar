package admin

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *SettingHandler) GetGlobalReasoningEffortSettings(c *gin.Context) {
	settings, err := h.settingService.GetGlobalReasoningEffortSettings(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, settings)
}

func (h *SettingHandler) UpdateGlobalReasoningEffortSettings(c *gin.Context) {
	var req service.GlobalReasoningEffortSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid global reasoning effort settings")
		return
	}
	settings, err := h.settingService.SetGlobalReasoningEffortSettings(c.Request.Context(), req)
	if err != nil {
		response.BadRequest(c, err.Error())
		return
	}
	response.Success(c, settings)
}
