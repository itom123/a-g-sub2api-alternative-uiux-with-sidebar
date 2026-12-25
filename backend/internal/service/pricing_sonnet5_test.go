package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/stretchr/testify/require"
)

// Spellings of Claude Sonnet 5 that the price feed does not list.
var unlistedSonnet5Spellings = []string{
	domain.DefaultBedrockModelMapping["claude-sonnet-5"],
	"us.anthropic.claude-sonnet-5-v1:0",
	"eu.anthropic.claude-sonnet-5-v1",
	"anthropic.claude-sonnet-5",
	"anthropic/claude-sonnet-5-thinking",
	"claude-sonnet-5-thinking",
	"CLAUDE-SONNET-5-THINKING",
	"claude-sonnet-5-latest",
	"claude-sonnet-5-high",
	"claude-sonnet-5-0",
	"claude-sonnet-5-20991231-thinking",
}

// The family match had no Sonnet 5 entry, so these names took the Sonnet 4 price.
func TestUnlistedSonnet5SpellingsTakeTheSonnet5Price(t *testing.T) {
	card := func(input, output, cacheRead float64) *LiteLLMModelPricing {
		return &LiteLLMModelPricing{InputCostPerToken: input, OutputCostPerToken: output, CacheReadInputTokenCost: cacheRead}
	}
	listed := map[string]*LiteLLMModelPricing{
		"claude-sonnet-4-20250514": card(3e-6, 15e-6, 0.3e-6),
		"claude-sonnet-4-5":        card(3e-6, 15e-6, 0.3e-6),
		"claude-sonnet-4-6":        card(3e-6, 15e-6, 0.3e-6),
		"claude-sonnet-5":          card(2e-6, 10e-6, 0.2e-6),
		"claude-sonnet-5-5":        card(2e-6, 10e-6, 0.1e-6),
		"claude-sonnet-5-6":        card(2e-6, 10e-6, 0.1e-6),
	}
	svc := &PricingService{pricingData: listed}

	for _, name := range unlistedSonnet5Spellings {
		require.Same(t, listed["claude-sonnet-5"], svc.GetModelPricing(name), name)
	}
	for name, want := range listed {
		require.Same(t, want, svc.GetModelPricing(name), "a listed name keeps its own price: "+name)
	}
	for _, name := range []string{
		"claude-sonnet-5-1", "claude-sonnet-5.5-latest", "us.anthropic.claude-sonnet-5-5-v1",
		"claude-sonnet-50", "claude-sonnet-4-5-thinking",
	} {
		require.NotSame(t, listed["claude-sonnet-5"], svc.GetModelPricing(name), "not Sonnet 5: "+name)
	}
}

// The bundled price file has no Sonnet 5 entry. The built-in price applies then,
// never the card of Sonnet 5.5 or 5.6, whose cache read price is half as much.
func TestSonnet5PriceWhenTheFeedDoesNotListIt(t *testing.T) {
	sonnet4 := &LiteLLMModelPricing{InputCostPerToken: 3e-6, OutputCostPerToken: 15e-6}
	svc := &PricingService{pricingData: map[string]*LiteLLMModelPricing{
		"claude-sonnet-4-20250514": sonnet4,
		"claude-sonnet-5-5":        {InputCostPerToken: 2e-6, OutputCostPerToken: 10e-6, CacheReadInputTokenCost: 0.1e-6},
		"claude-sonnet-5-6":        {InputCostPerToken: 2e-6, OutputCostPerToken: 10e-6, CacheReadInputTokenCost: 0.1e-6},
	}}

	for _, name := range append([]string{"claude-sonnet-5"}, unlistedSonnet5Spellings...) {
		got := svc.GetModelPricing(name)
		require.NotNil(t, got, name)
		require.InDelta(t, 2e-6, got.InputCostPerToken, 1e-15, name)
		require.InDelta(t, 10e-6, got.OutputCostPerToken, 1e-15, name)
		require.InDelta(t, 2.5e-6, got.CacheCreationInputTokenCost, 1e-15, name)
		require.InDelta(t, 4e-6, got.CacheCreationInputTokenCostAbove1hr, 1e-15, name)
		require.InDelta(t, 0.2e-6, got.CacheReadInputTokenCost, 1e-15, name)
	}
}

// With no price feed at all, billing uses its built-in prices.
func TestSonnet5BuiltInBillingPrice(t *testing.T) {
	svc := NewBillingService(&config.Config{}, nil)

	for _, name := range append([]string{"claude-sonnet-5"}, unlistedSonnet5Spellings...) {
		got, err := svc.GetModelPricing(name)
		require.NoError(t, err, name)
		require.InDelta(t, 2e-6, got.InputPricePerToken, 1e-15, name)
		require.InDelta(t, 10e-6, got.OutputPricePerToken, 1e-15, name)
		require.InDelta(t, 2.5e-6, got.CacheCreationPricePerToken, 1e-15, name)
		require.InDelta(t, 2.5e-6, got.CacheCreation5mPrice, 1e-15, name)
		require.InDelta(t, 4e-6, got.CacheCreation1hPrice, 1e-15, name)
		require.InDelta(t, 0.2e-6, got.CacheReadPricePerToken, 1e-15, name)
		require.True(t, got.SupportsCacheBreakdown, name)
	}
}
