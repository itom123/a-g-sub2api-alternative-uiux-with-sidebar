package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

// The Claude models after Sonnet 5 that have a price of their own.
var claude5xPricedModels = []string{
	"claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-5", "claude-sonnet-5-6",
	"claude-haiku-5-5", "claude-fable-5-2", "claude-mythos-5-2",
}

// Spellings of a model that the price feed does not list.
func unlistedSpellings(id string) []string {
	dotted := id[:len(id)-2] + "." + id[len(id)-1:]
	return []string{
		"us.anthropic." + id + "-v1",
		"anthropic." + id + "-latest",
		"anthropic/" + dotted + "-latest",
		id + "-latest",
		id + "-xyz",
		id + "[1m]",
		"CLAUDE" + id[len("claude"):] + "-Latest",
	}
}

// Older and neighbouring models, each with a price no other entry has.
func claude5xFeed() map[string]*LiteLLMModelPricing {
	feed := map[string]*LiteLLMModelPricing{}
	for i, key := range append([]string{
		"claude-3-haiku-20240307", "claude-haiku-4-5", "claude-sonnet-4-6", "claude-opus-4-8",
		"claude-opus-5", "claude-sonnet-5", "claude-fable-5",
	}, claude5xPricedModels...) {
		feed[key] = &LiteLLMModelPricing{InputCostPerToken: float64(i+1) * 1e-6, OutputCostPerToken: float64(i+1) * 5e-6}
	}
	return feed
}

// The family match knew only the exact IDs, so these names took an older model's
// price: Sonnet 4.6 for Sonnet 5.5, Opus 5 for Opus 5.5, Claude 3 Haiku for Haiku 5.5.
func TestUnlistedClaude5xSpellingsTakeTheirOwnPrice(t *testing.T) {
	feed := claude5xFeed()
	svc := &PricingService{pricingData: feed}

	for _, id := range claude5xPricedModels {
		for _, name := range unlistedSpellings(id) {
			require.Same(t, feed[id], svc.GetModelPricing(name), name)
		}
	}
	for name, want := range feed {
		require.Same(t, want, svc.GetModelPricing(name), "a listed name keeps its own price: "+name)
	}
}

// Without an entry for the model, the built-in price of the same model applies.
func TestClaude5xPriceWhenTheFeedDoesNotListIt(t *testing.T) {
	svc := &PricingService{pricingData: map[string]*LiteLLMModelPricing{
		"claude-opus-5":     {InputCostPerToken: 5e-6},
		"claude-sonnet-4-6": {InputCostPerToken: 3e-6},
	}}

	for _, id := range claude5xPricedModels {
		want := svc.GetModelPricing(id)
		require.NotNil(t, want, id)
		for _, name := range unlistedSpellings(id) {
			require.Same(t, want, svc.GetModelPricing(name), name)
		}
	}
}

// With no price feed at all, billing uses its built-in prices.
func TestClaude5xBuiltInBillingPrice(t *testing.T) {
	svc := NewBillingService(&config.Config{}, nil)

	for _, id := range claude5xPricedModels {
		want, err := svc.GetModelPricing(id)
		require.NoError(t, err, id)
		for _, name := range unlistedSpellings(id) {
			got, err := svc.GetModelPricing(name)
			require.NoError(t, err, name)
			require.Equal(t, want, got, name)
		}
	}
}

// Fast mode doubles the price of Opus 5.5 and 5.6 under any spelling.
func TestUnlistedOpus55SpellingsKeepTheFastModePrice(t *testing.T) {
	svc := NewBillingService(&config.Config{}, &PricingService{pricingData: claude5xFeed()})

	for _, id := range []string{"claude-opus-5-5", "claude-opus-5-6"} {
		for _, name := range append([]string{id}, unlistedSpellings(id)...) {
			got, err := svc.GetModelPricing(name)
			require.NoError(t, err, name)
			require.NotNil(t, got.FastMultiplier, name)
			require.InDelta(t, 2.0, *got.FastMultiplier, 1e-9, name)
		}
	}
}

// A minor version or a date that only looks like one of these is another model.
func TestOtherClaude5NamesDoNotTakeAClaude5xPrice(t *testing.T) {
	feed := claude5xFeed()
	svc := &PricingService{pricingData: feed}

	for name, want := range map[string]string{
		"claude-opus-5-50":                      "claude-opus-5",
		"us.anthropic.claude-opus-5-20991231":   "claude-opus-5",
		"us.anthropic.claude-sonnet-5-v1":       "claude-sonnet-5",
		"us.anthropic.claude-sonnet-4-6-v1":     "claude-sonnet-4-6",
		"us.anthropic.claude-opus-4-8-v1":       "claude-opus-4-8",
		"claude-opus-5-thinking":                "claude-opus-5",
		"us.anthropic.claude-sonnet-5-20991231": "claude-sonnet-5",
	} {
		require.Same(t, feed[want], svc.GetModelPricing(name), name)
	}
}
