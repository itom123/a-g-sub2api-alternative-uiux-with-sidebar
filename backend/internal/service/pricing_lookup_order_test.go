package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// Several entries can answer one unlisted spelling, and their long-context
// tiers differ. The entry must be chosen by name, not by map iteration order.
func TestPricingLookupIgnoresMapIterationOrder(t *testing.T) {
	flat := func(input float64) *LiteLLMModelPricing {
		return &LiteLLMModelPricing{InputCostPerToken: input, OutputCostPerToken: 5 * input}
	}
	long := func(input float64) *LiteLLMModelPricing {
		p := flat(input)
		p.LongContextInputTokenThreshold, p.LongContextInputCostMultiplier, p.LongContextOutputCostMultiplier = 200000, 2, 1.5
		return p
	}
	svc := &PricingService{pricingData: map[string]*LiteLLMModelPricing{
		"claude-sonnet-4-20250514":           long(3e-6),
		"claude-sonnet-4-5":                  flat(3e-6),
		"claude-sonnet-4-5-20250929":         flat(3e-6),
		"claude-sonnet-4-5-20250929-v1:0":    long(3e-6),
		"claude-sonnet-4-6":                  flat(3e-6),
		"anthropic.claude-sonnet-4-20250514": long(4e-6),
		"claude-3-opus-20240229":             flat(15e-6),
		"claude-4-opus-20250514":             flat(15e-6),
		"claude-4-sonnet-20250514":           long(3e-6),
		"claude-opus-4-20250514":             flat(15e-6),
		"claude-opus-4-8":                    flat(5e-6),
		// Not a real model: versions compare as numbers, so 4-10 is after 4-8.
		"claude-opus-4-10": flat(6e-6),
	}}

	for _, tc := range []struct {
		why, name, entry string
		identified       bool
	}{
		{"no listed model in the name: the family's newest", "claude-sonnet-xyz", "claude-sonnet-4-6", false},
		{"an unlisted minor version is not the older model", "claude-sonnet-4-7", "claude-sonnet-4-6", false},
		{"newest by version number", "claude-opus-xyz", "claude-opus-4-10", false},
		{"a listed model of the family's other pattern", "claude-3-opus-xyz", "claude-3-opus-20240229", false},
		{"suffix on the family's first model", "claude-sonnet-4-thinking", "claude-sonnet-4-20250514", false},
		{"a listed model in the other word order", "claude-4-opus-20250514-thinking", "claude-4-opus-20250514", false},
		{"a listed model in the other word order", "claude-4-sonnet-20250514-thinking", "claude-4-sonnet-20250514", false},
		{"the -0 alias of the first model", "claude-sonnet-4-0", "claude-sonnet-4-20250514", false},
		{"suffix on a listed model", "claude-sonnet-4-5-thinking", "claude-sonnet-4-5", false},
		{"suffix on a newer model of the family", "claude-sonnet-4-6-thinking", "claude-sonnet-4-6", false},
		{"dot spelling of the version", "claude-sonnet-4.6-thinking", "claude-sonnet-4-6", false},
		{"channel prefix before the model name", "us.anthropic.claude-sonnet-4-6-thinking", "claude-sonnet-4-6", false},
		{"suffix on a listed dated release", "claude-sonnet-4-5-20250929-thinking", "claude-sonnet-4-5-20250929", false},
		{"unlisted date: the undated entry", "claude-sonnet-4-5-20991231", "claude-sonnet-4-5", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			want := svc.pricingData[tc.entry]
			// Go randomises each map range, so repeat until every order shows up.
			for range 300 {
				require.Same(t, want, svc.GetModelPricing(tc.name), tc.why)
				if tc.identified {
					require.Same(t, want, svc.GetIdentifiedModelPricing(tc.name), tc.why)
				}
			}
		})
	}
}
