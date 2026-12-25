//go:build unit

package service

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

// namesTestBilling loads a small price list in the form of the live one: each
// model has its own price, and aliases are entries with no price.
func namesTestBilling(t *testing.T) *BillingService {
	t.Helper()
	priced := map[string][2]float64{ // input, output, USD per 1M tokens
		"claude-3-haiku-20240307": {0.25, 1.25},
		"claude-fable-5":          {10, 50},
		"claude-fable-5-2":        {8, 40},
		"claude-haiku-4-5":        {1, 5},
		"claude-haiku-5-5":        {0.1, 0.5},
		"claude-mythos-preview":   {10, 50},
		"claude-opus-4-8":         {5, 25},
		"claude-opus-5-5":         {4.4, 22},
		"claude-opus-5-6":         {4, 20},
		"claude-sonnet-4-5":       {3.3, 16},
		"claude-sonnet-4-6":       {3, 15},
		"claude-sonnet-5-6":       {2, 10},
		"deepseek-flash":          {0.3, 1.2},
		"deepseek-v4-pro":         {1.32, 3.96},
		"gemini-3.8-flash-cyber":  {1.5, 7.5},
		"gpt-5.4":                 {2.5, 15},
		"gpt-6.2-sol":             {4, 10},
		"gpt-audio":               {2.5, 11},
		"grok-4.7":                {4, 6},
		"grok-4.7-fast":           {6, 12},
		"kimi-k3":                 {3.1, 14},
		"mistral":                 {1, 2},
		"o3-mini":                 {1.1, 4.4},
	}
	list := map[string]any{}
	for name, p := range priced {
		list[name] = map[string]any{"input_cost_per_token": p[0] / 1e6, "output_cost_per_token": p[1] / 1e6, "mode": "chat"}
	}
	for alias, target := range map[string]string{
		"claude-fable-latest":  "claude-fable-5-2",
		"claude-haiku-latest":  "claude-haiku-5-5",
		"claude-opus-latest":   "claude-opus-5-6",
		"claude-sonnet-latest": "claude-sonnet-5-6",
		"deepseek-pro-latest":  "deepseek-v4-pro",
		"gpt-sol-latest":       "gpt-6.2-sol",
		"kimi-latest":          "kimi-k3",
	} {
		list[alias] = map[string]any{"alias_of": target}
	}
	body, err := json.Marshal(list)
	require.NoError(t, err)
	path := filepath.Join(t.TempDir(), "prices.json")
	require.NoError(t, os.WriteFile(path, body, 0o600))

	cfg := &config.Config{}
	prices := &PricingService{cfg: cfg}
	require.NoError(t, prices.loadPricingData(path))
	return NewBillingService(cfg, prices)
}

// One model has one price, however a request writes its name.
func TestAModelHasOnePriceHoweverItsNameIsWritten(t *testing.T) {
	billing := namesTestBilling(t)
	for name, listed := range map[string]string{
		// The price list's own aliases.
		"claude-opus-latest":   "claude-opus-5-6",
		"claude-sonnet-latest": "claude-sonnet-5-6",
		"deepseek-pro-latest":  "deepseek-v4-pro",
		"gpt-sol-latest":       "gpt-6.2-sol",
		"kimi-latest":          "kimi-k3",
		// No version means the current model.
		"claude-opus":            "claude-opus-5-6",
		"claude-sonnet":          "claude-sonnet-5-6",
		"claude-sonnet-xyz":      "claude-sonnet-5-6",
		"claude-sonnet-thinking": "claude-sonnet-5-6",
		"claude-fable":           "claude-fable-5-2",
		"haiku":                  "claude-haiku-5-5",
		"deepseek-pro":           "deepseek-v4-pro",
		// Endings that do not change the model.
		"claude-haiku-4-5-thinking":             "claude-haiku-4-5",
		"claude-haiku-4-5[1m]":                  "claude-haiku-4-5",
		"gemini-3.8-flash-cyber-low":            "gemini-3.8-flash-cyber",
		"gemini-3.8-flash-cyber-preview":        "gemini-3.8-flash-cyber",
		"vendor/claude-mythos-preview-thinking": "claude-mythos-preview",
		"gpt-audio-high":                        "gpt-audio",
		"gpt-audio-latest":                      "gpt-audio",
		"o3-mini-high":                          "o3-mini",
		"kimi-k3[1m]":                           "kimi-k3",
		"vendor/grok-4.7-thinking":              "grok-4.7",
		"grok-4.7-fast-thinking":                "grok-4.7-fast",
		// Other ways to write a Claude name.
		"claude-haiku-4.5":                            "claude-haiku-4-5",
		"claude-4-5-haiku":                            "claude-haiku-4-5",
		"claude-haiku-4-5-internal":                   "claude-haiku-4-5",
		"claude-haiku-4-5@20991231":                   "claude-haiku-4-5",
		"us.anthropic.claude-haiku-4-5-20991231-v1:0": "claude-haiku-4-5",
		"claude-sonnet-4-5-internal":                  "claude-sonnet-4-5",
		// A vendor prefix does not take a model out of its price rule.
		"vendor/deepseek-flash":  "deepseek-flash",
		"models/deepseek-v4-pro": "deepseek-v4-pro",
	} {
		t.Run(name, func(t *testing.T) {
			want, err := billing.GetModelPricing(listed)
			require.NoError(t, err)
			got, err := billing.GetModelPricing(name)
			require.NoError(t, err)
			require.Equal(t, want.InputPricePerToken, got.InputPricePerToken, "input")
			require.Equal(t, want.OutputPricePerToken, got.OutputPricePerToken, "output")
			require.Equal(t, want.CacheReadPricePerToken, got.CacheReadPricePerToken, "cache read")
			require.Equal(t, want.CacheCreationPricePerToken, got.CacheCreationPricePerToken, "cache write")
		})
	}
}

// Words that name another model, or another price, are not dropped.
func TestNameResolutionKeepsDifferentModelsApart(t *testing.T) {
	billing := namesTestBilling(t)

	_, err := billing.GetModelPricing("mistral-medium")
	require.ErrorIs(t, err, ErrModelPricingUnavailable, `"medium" is a model size here, not an effort level`)

	for _, name := range []string{"claude-haiku-4-5-fast", "gpt-audio-mini", "claude-fable-5-2-preview", "vendor/claude-opus-5-5-preview"} {
		require.Empty(t, billing.pricingService.ListedModelName(name), name)
	}
}
