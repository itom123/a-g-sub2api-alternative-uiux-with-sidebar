package admin

import (
	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

func (h *SettingHandler) GetProviderPricingVisibility(c *gin.Context) {
	policy, err := h.settingService.GetProviderPricingVisibility(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	providers := make([]gin.H, 0)
	for _, spec := range domain.Platforms() {
		providers = append(providers, gin.H{"id": spec.ID, "visible": !policy.Hidden(spec.ID)})
	}
	c.Header("Cache-Control", "no-store")
	response.Success(c, gin.H{"policy": policy, "providers": providers})
}

func (h *SettingHandler) UpdateProviderPricingVisibility(c *gin.Context) {
	var req struct {
		Provider string `json:"provider" binding:"required"`
		Visible  *bool  `json:"visible" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "provider and visible are required")
		return
	}
	if _, ok := domain.LookupPlatform(req.Provider); !ok {
		response.BadRequest(c, "unsupported provider")
		return
	}
	policy, err := h.settingService.SetProviderPricingVisibility(c.Request.Context(), req.Provider, *req.Visible)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	response.Success(c, policy)
}
