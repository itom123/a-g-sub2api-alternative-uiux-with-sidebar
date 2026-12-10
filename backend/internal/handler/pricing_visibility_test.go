//go:build unit

package handler

import (
	"encoding/json"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestPricingVisibilityRedactsAllCustomerQuoteSurfacesWithoutRemovingModels(t *testing.T) {
	price := 777.0
	quote := &userSupportedModelPricing{InputPrice: &price}
	groups := []modelPlazaGroup{{ID: 9, Models: []modelPlazaModel{{Name: "private-quote", Platform: "openai", Pricing: quote, OfficialPricing: &modelPlazaOfficialPricing{InputPrice: &price}, TimePricing: &modelPlazaTimePricing{Periods: []modelPlazaTimePricingPeriod{{Multiplier: 777}}}, CacheWrite12hPrices: []service.PlazaCacheWritePrice{{Price: &price}}}, {Name: "visible-quote", Platform: "anthropic", Pricing: quote}}}}
	channels := []userAvailableChannel{{Platforms: []userChannelPlatformSection{{Groups: []userAvailableGroup{{ID: 9}}, SupportedModels: []userSupportedModel{{Name: "private-quote", Platform: "openai", Pricing: quote}, {Name: "visible-quote", Platform: "anthropic", Pricing: quote}}}}}}
	policy := service.ProviderPricingVisibility{HiddenProviders: []string{"openai"}}
	redactPlazaProviderPricing(groups, policy)
	redactChannelProviderPricing(channels, policy)
	require.Len(t, groups[0].Models, 2)
	require.Len(t, channels[0].Platforms[0].Groups, 1)
	for _, value := range []any{groups[0].Models[0], channels[0].Platforms[0].SupportedModels[0]} {
		raw, err := json.Marshal(value)
		require.NoError(t, err)
		require.Contains(t, string(raw), "private-quote")
		require.Contains(t, string(raw), "\"pricing_hidden\":true")
		require.NotContains(t, string(raw), "777")
	}
	require.Equal(t, quote, groups[0].Models[1].Pricing)
	require.Equal(t, quote, channels[0].Platforms[0].SupportedModels[1].Pricing)
	require.Equal(t, 777.0, *quote.InputPrice)
}
