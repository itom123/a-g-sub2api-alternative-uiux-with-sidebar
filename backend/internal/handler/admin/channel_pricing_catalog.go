package admin

import (
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type channelPricingCatalogItem struct {
	Model    string `json:"model"`
	Platform string `json:"platform"`
	Pricing  gin.H  `json:"pricing"`
}

// GetPricingCatalog reads standard model prices without creating or modifying
// channel pricing, mappings, group rates, or model permissions. Token prices
// remain USD per token, matching GetModelDefaultPricing and the billing service.
// GET /api/v1/admin/channels/pricing/catalog
func (h *ChannelHandler) GetPricingCatalog(c *gin.Context) {
	platform := strings.ToLower(strings.TrimSpace(c.Query("platform")))
	platforms := domain.Platforms()
	if platform != "" && platform != "all" {
		spec, ok := domain.LookupPlatform(platform)
		if !ok {
			response.BadRequest(c, "unsupported platform")
			return
		}
		platforms = []domain.PlatformSpec{spec}
	}
	search := strings.ToLower(strings.TrimSpace(c.Query("search")))
	if !utf8.ValidString(search) || utf8.RuneCountInString(search) > 200 {
		response.BadRequest(c, "search must contain at most 200 characters")
		return
	}
	page, ok := catalogPageParameter(c, "page", 1, 1_000_000)
	if !ok {
		return
	}
	pageSize, ok := catalogPageParameter(c, "page_size", 50, 100)
	if !ok {
		return
	}
	if h.billingService == nil {
		response.Error(c, 503, "Model pricing is unavailable")
		return
	}

	selected := make(map[string]bool, len(platforms))
	items := make([]channelPricingCatalogItem, 0)
	seen := make(map[string]bool)
	add := func(model, platform string) {
		model = strings.TrimSpace(model)
		if !selected[platform] || model == "" || model == "__other__" || strings.Contains(model, "*") {
			return
		}
		if search != "" && !strings.Contains(strings.ToLower(model), search) {
			return
		}
		key := platform + "\x00" + strings.ToLower(model)
		if seen[key] {
			return
		}
		seen[key] = true
		items = append(items, channelPricingCatalogItem{Model: model, Platform: platform})
	}
	for _, spec := range platforms {
		selected[spec.ID] = true
		for _, model := range h.pricingService.ListReferenceModelNamesForPlatform(spec) {
			add(model, spec.ID)
		}
	}
	// Existing concrete channel aliases belong in an admin reference lookup too.
	// Reuse the channel's catalog enumeration, but deliberately ignore its prices.
	if h.channelService != nil {
		channels, err := h.channelService.ListAvailable(c.Request.Context())
		if err != nil {
			response.ErrorFrom(c, err)
			return
		}
		for _, channel := range channels {
			for _, model := range channel.SupportedModels {
				add(model.Name, model.Platform)
			}
		}
	}
	sort.Slice(items, func(i, j int) bool {
		if items[i].Platform != items[j].Platform {
			return items[i].Platform < items[j].Platform
		}
		return items[i].Model < items[j].Model
	})
	total := len(items)
	start := min((page-1)*pageSize, total)
	end := min(start+pageSize, total)
	pageItems := items[start:end]
	for i := range pageItems {
		pageItems[i].Pricing = h.referenceModelPricing(pageItems[i].Model)
	}
	var sourceUpdatedAt any
	if h.pricingService != nil {
		sourceUpdatedAt = h.pricingService.GetStatus()["last_updated"]
	}
	response.Success(c, gin.H{"items": pageItems, "total": total, "page": page, "page_size": pageSize, "source_updated_at": sourceUpdatedAt})
}

func catalogPageParameter(c *gin.Context, name string, fallback, maximum int) (int, bool) {
	values, present := c.Request.URL.Query()[name]
	if !present {
		return fallback, true
	}
	if len(values) != 1 {
		response.BadRequest(c, name+" must be specified once")
		return 0, false
	}
	value, err := strconv.Atoi(values[0])
	if err != nil || value < 1 || value > maximum {
		response.BadRequest(c, name+" is outside the allowed range")
		return 0, false
	}
	return value, true
}

func (h *ChannelHandler) referenceModelPricing(model string) gin.H {
	var catalog *service.LiteLLMModelPricing
	if h.pricingService != nil {
		catalog = h.pricingService.GetIdentifiedModelPricing(model)
	}
	pricing, err := h.billingService.GetModelPricing(model)
	if err != nil {
		// Image-only cards are valid reference entries, but absent token rates
		// must not be displayed as free token prices.
		if catalog != nil && catalog.TokenPricingAbsent && catalog.Mode == "image_generation" {
			return gin.H{"found": true, "billing_mode": "image", "input_price": nil,
				"output_price": nil, "cache_write_price": nil, "cache_write_1h_price": nil,
				"cache_write_12h_price": nil, "cache_read_price": nil,
				"image_input_price":  catalog.InputCostPerImageToken,
				"image_output_price": catalog.OutputCostPerImageToken, "image_price": catalog.OutputCostPerImage,
				"reasoning_effort_multipliers": nil}
		}
		return gin.H{"found": false}
	}
	cacheWritePrice := pricing.CacheCreationPricePerToken
	var cacheWrite1hPrice *float64
	if pricing.SupportsCacheBreakdown {
		if pricing.CacheCreation5mPrice > 0 {
			cacheWritePrice = pricing.CacheCreation5mPrice
		}
		cacheWrite1hPrice = &pricing.CacheCreation1hPrice
	}
	return gin.H{
		"found": true, "billing_mode": "token",
		"input_price": pricing.InputPricePerToken, "output_price": pricing.OutputPricePerToken,
		"cache_write_price": cacheWritePrice, "cache_write_1h_price": cacheWrite1hPrice,
		"cache_write_12h_price": pricing.CacheCreation12hPricePerToken, "cache_read_price": pricing.CacheReadPricePerToken,
		"image_input_price": pricing.ImageInputPricePerToken, "image_output_price": pricing.ImageOutputPricePerToken,
		"image_cache_read_price":       positiveReferenceMetadata(pricing.ImageCacheReadPricePerToken),
		"reasoning_effort_multipliers": pricing.ReasoningEffortMultipliers,
		"input_price_priority":         positiveReferenceMetadata(pricing.InputPricePerTokenPriority), "output_price_priority": positiveReferenceMetadata(pricing.OutputPricePerTokenPriority),
		"cache_write_price_priority": positiveReferenceMetadata(pricing.CacheCreationPricePerTokenPriority), "cache_read_price_priority": positiveReferenceMetadata(pricing.CacheReadPricePerTokenPriority),
		"fast_multiplier": pricing.FastMultiplier, "flex_multiplier": pricing.FlexMultiplier,
		"ultrafast_multiplier":                   positiveReferenceMetadata(pricing.UltrafastMultiplier),
		"supports_cache_breakdown":               pricing.SupportsCacheBreakdown,
		"long_context_input_threshold":           pricing.LongContextInputThreshold,
		"long_context_input_threshold_inclusive": pricing.LongContextThresholdInclusive,
		"long_context_input_multiplier":          positiveReferenceMetadata(pricing.LongContextInputMultiplier),
		"long_context_output_multiplier":         positiveReferenceMetadata(pricing.LongContextOutputMultiplier),
	}
}

// Optional service-tier/ladder metadata uses zero internally for "not configured".
// Unlike standard token rates (which may explicitly be free), it must not be
// rendered as a zero-priced priority tier or a zero billing multiplier.
func positiveReferenceMetadata(value float64) *float64 {
	if value <= 0 {
		return nil
	}
	return &value
}
