//go:build unit

package admin

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

const referenceCatalogFixture = `{
	"reference-alpha": {"litellm_provider":"openai","mode":"chat","input_cost_per_token":0.000003,"output_cost_per_token":0.000009,"cache_creation_input_token_cost":0,"cache_creation_input_token_cost_above_12hr":0,"cache_read_input_token_cost":0,"input_cost_per_token_above_272k_tokens":0.000006,"output_cost_per_token_above_272k_tokens":0.0000135},
	"reference-beta": {"litellm_provider":"openai","mode":"chat","input_cost_per_token":0,"output_cost_per_token":0.000002},
	"reference-claude": {"litellm_provider":"anthropic","mode":"chat","input_cost_per_token":0.000004,"output_cost_per_token":0.000008},
	"reference-image": {"litellm_provider":"gemini","mode":"image_generation","output_cost_per_image":0.03}
}`

func referenceCatalogHandler(t *testing.T) *ChannelHandler {
	t.Helper()
	dir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(dir, "model_pricing.json"), []byte(referenceCatalogFixture), 0600))
	cfg := &config.Config{Pricing: config.PricingConfig{DataDir: dir, UpdateIntervalHours: 24}}
	pricing := service.NewPricingService(cfg, nil)
	require.NoError(t, pricing.Initialize())
	t.Cleanup(pricing.Stop)
	return NewChannelHandler(nil, service.NewBillingService(cfg, pricing), pricing)
}

func referenceCatalogRequest(h *ChannelHandler, query string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/catalog", h.GetPricingCatalog)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/catalog"+query, nil))
	return w
}

func referenceCatalogBody(t *testing.T, w *httptest.ResponseRecorder) struct {
	Items    []channelPricingCatalogItem `json:"items"`
	Total    int                         `json:"total"`
	Page     int                         `json:"page"`
	PageSize int                         `json:"page_size"`
} {
	t.Helper()
	var body struct {
		Data struct {
			Items    []channelPricingCatalogItem `json:"items"`
			Total    int                         `json:"total"`
			Page     int                         `json:"page"`
			PageSize int                         `json:"page_size"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
	return body.Data
}

func TestChannelPricingCatalogFiltersAndPaginatesReferencePrices(t *testing.T) {
	h := referenceCatalogHandler(t)
	w := referenceCatalogRequest(h, "?platform=OPENAI&search=REFERENCE-&page_size=1&page=2")
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	body := referenceCatalogBody(t, w)
	require.Equal(t, 2, body.Total)
	require.Equal(t, 2, body.Page)
	require.Equal(t, 1, body.PageSize)
	require.Len(t, body.Items, 1)
	require.Equal(t, "reference-beta", body.Items[0].Model)
	require.Equal(t, "openai", body.Items[0].Platform)
	require.Equal(t, true, body.Items[0].Pricing["found"])
	require.Equal(t, float64(0), body.Items[0].Pricing["input_price"], "an explicit free rate stays zero")
	require.Equal(t, 0.000002, body.Items[0].Pricing["output_price"], "API units remain USD per token, not per million or CNY")
	require.Nil(t, body.Items[0].Pricing["cache_write_1h_price"])
	require.Nil(t, body.Items[0].Pricing["cache_write_12h_price"])
	require.Nil(t, body.Items[0].Pricing["input_price_priority"], "missing priority pricing is not a free tier")
	require.Nil(t, body.Items[0].Pricing["long_context_input_multiplier"], "missing ladder is not a zero multiplier")

	w = referenceCatalogRequest(h, "?platform=openai&search=reference-alpha")
	alpha := referenceCatalogBody(t, w).Items[0].Pricing
	require.Equal(t, 0.000003, alpha["input_price"])
	require.Equal(t, float64(0), alpha["cache_write_12h_price"], "explicit zero 12h price is not missing")
	require.Equal(t, float64(272000), alpha["long_context_input_threshold"])
	require.Equal(t, float64(2), alpha["long_context_input_multiplier"])

	w = referenceCatalogRequest(h, "?search=reference-&page=999")
	body = referenceCatalogBody(t, w)
	require.Equal(t, 5, body.Total, "Anthropic reference also appears under the Antigravity platform")
	require.NotNil(t, body.Items)
	require.Empty(t, body.Items)
}

func TestChannelPricingCatalogImageOnlyCardHasNoFreeTokenPrices(t *testing.T) {
	h := referenceCatalogHandler(t)
	w := referenceCatalogRequest(h, "?platform=gemini&search=reference-image")
	require.Equal(t, http.StatusOK, w.Code)
	body := referenceCatalogBody(t, w)
	require.Len(t, body.Items, 1)
	p := body.Items[0].Pricing
	require.Equal(t, true, p["found"])
	require.Equal(t, "image", p["billing_mode"])
	require.Nil(t, p["input_price"])
	require.Nil(t, p["output_price"])
	require.Equal(t, 0.03, p["image_price"])
}

func TestChannelPricingCatalogRejectsInvalidParameters(t *testing.T) {
	h := referenceCatalogHandler(t)
	for _, query := range []string{
		"?platform=composite", "?platform=unknown", "?page=0", "?page=bad", "?page=",
		"?page=1000001", "?page_size=0", "?page_size=101", "?page_size=9999999999999999999",
		"?page=1&page=2", "?search=" + strings.Repeat("x", 201),
	} {
		t.Run(query, func(t *testing.T) {
			w := referenceCatalogRequest(h, query)
			require.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
		})
	}
}

type referenceCatalogChannels struct {
	service.ChannelRepository
	channel service.Channel
	reads   int
}

func (r *referenceCatalogChannels) ListAll(context.Context) ([]service.Channel, error) {
	r.reads++
	return []service.Channel{r.channel}, nil
}

type referenceCatalogGroups struct{ service.GroupRepository }

func (*referenceCatalogGroups) ListActive(context.Context) ([]service.Group, error) { return nil, nil }

// Including a configured alias must not read/use its operator's custom price.
// Unimplemented write methods on the embedded repository also catch accidental writes.
func TestChannelPricingCatalogIncludesConfiguredAliasesWithoutUsingOverrides(t *testing.T) {
	h := referenceCatalogHandler(t)
	customPrice := 0.9
	repo := &referenceCatalogChannels{channel: service.Channel{
		ID: 5, Status: service.StatusActive,
		ModelMapping: map[string]map[string]string{"openai": {"reference-configured-alias": "reference-alpha"}},
		ModelPricing: []service.ChannelModelPricing{{Platform: "openai", Models: []string{"reference-alpha"}, InputPrice: &customPrice}},
	}}
	h.channelService = service.NewChannelService(repo, &referenceCatalogGroups{}, nil, nil, nil)
	w := referenceCatalogRequest(h, "?platform=openai&search=reference-")
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	body := referenceCatalogBody(t, w)
	require.Equal(t, 3, body.Total)
	prices := map[string]gin.H{}
	for _, item := range body.Items {
		prices[item.Model] = item.Pricing
	}
	require.Equal(t, 0.000003, prices["reference-alpha"]["input_price"])
	require.Equal(t, false, prices["reference-configured-alias"]["found"], "a custom routing alias has no implied reference price")
	require.Equal(t, 1, repo.reads)
	require.Equal(t, 0.9, *repo.channel.ModelPricing[0].InputPrice)
}
