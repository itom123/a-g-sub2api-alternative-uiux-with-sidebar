package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

// backupAsFeed is a price feed that gives the same figures as the backup table.
func backupAsFeed(t *testing.T) map[string]*LiteLLMModelPricing {
	t.Helper()
	data, err := (&PricingService{}).parsePricingData([]byte(officialBackupPricingJSON))
	require.NoError(t, err)
	return data
}

func TestPriceFeedIsNeverOverridden(t *testing.T) {
	const feed = `{
		"gpt-5.6-sol": {"input_cost_per_token": 0.000004, "output_cost_per_token": 0.00002},
		"gpt-5.6-terra": {"input_cost_per_token": 0.000007, "output_cost_per_token": 0.00002},
		"claude-sonnet-5-5": {"input_cost_per_token": 0.000003, "output_cost_per_token": 0.000015, "cache_read_input_token_cost": 0.0000002}
	}`
	data, err := (&PricingService{}).parsePricingData([]byte(feed))
	require.NoError(t, err)
	require.Len(t, data, 3, "a model that the feed does not list is not added to it")
	billing := NewBillingService(&config.Config{}, &PricingService{pricingData: data})
	for model, want := range map[string]float64{"gpt-5.6-sol": 4e-6, "gpt-5.6-terra-high": 7e-6, "claude-sonnet-5-5": 3e-6} {
		pricing, err := billing.GetModelPricing(model)
		require.NoError(t, err)
		require.InDelta(t, want, pricing.InputPricePerToken, 1e-15, model)
	}

	// Without an entry in the feed, the backup figure applies.
	pricing, err := NewBillingService(&config.Config{}, nil).GetModelPricing("gpt-5.6-sol")
	require.NoError(t, err)
	require.InDelta(t, 5e-6, pricing.InputPricePerToken, 1e-15)

	// A local override file is still the operator's last word.
	svc := newPricingServiceWithOverride(t, `{"claude-sonnet-5-5":{"cache_read_input_token_cost":0.0000003}}`)
	data, err = svc.parsePricingData([]byte(feed))
	require.NoError(t, err)
	require.InDelta(t, 0.3e-6, data["claude-sonnet-5-5"].CacheReadInputTokenCost, 1e-15)
}

func TestOpenAI12hCacheBillingUsesSeparateWritesAcrossTiers(t *testing.T) {
	data := backupAsFeed(t)
	for _, dynamic := range []bool{false, true} {
		var pricing *PricingService
		if dynamic {
			pricing = &PricingService{pricingData: data}
		}
		billing := NewBillingService(&config.Config{}, pricing)
		for _, tier := range []struct {
			name       string
			multiplier float64
		}{{"default", 1}, {"fast", 2}, {"flex", 0.5}, {"ultrafast", 6}} {
			usage, ok := openAIUsageFromGJSON(gjson.Parse(`{"input_tokens":12000,"output_tokens":100,"input_tokens_details":{"cached_tokens":4000,"cache_write_tokens":7000,"cache_write_tokens_details":{"ttl_30m_tokens":3000,"ttl_12h_tokens":4000}}}`))
			require.True(t, ok)
			require.Equal(t, 4000, usage.CacheCreation12hInputTokens)
			cost, err := billing.CalculateCostWithServiceTier("gpt-6.1-sol", UsageTokens{
				InputTokens:  usage.InputTokens - usage.CacheReadInputTokens - usage.CacheCreationInputTokens,
				OutputTokens: usage.OutputTokens, CacheReadTokens: usage.CacheReadInputTokens,
				CacheCreationTokens: usage.CacheCreationInputTokens, CacheCreation30mTokens: usage.CacheCreation30mInputTokens, CacheCreation12hTokens: usage.CacheCreation12hInputTokens,
			}, 1.1, tier.name)
			require.NoError(t, err)
			require.InDelta(t, 1000*2e-6*tier.multiplier, cost.InputCost, 1e-12)
			require.InDelta(t, (3000*2.5e-6+4000*5e-6)*tier.multiplier, cost.CacheCreationCost, 1e-12)
			require.InDelta(t, 4000*0.1e-6*tier.multiplier, cost.CacheReadCost, 1e-12)
			require.InDelta(t, cost.TotalCost*1.1, cost.ActualCost, 1e-12)
		}
	}
}

func TestOpenAI12hCacheLongContextAndCustomPrices(t *testing.T) {
	billing := NewBillingService(&config.Config{}, nil)
	tokens := UsageTokens{InputTokens: 261000, CacheReadTokens: 4000, CacheCreationTokens: 7000, CacheCreation30mTokens: 3000, CacheCreation12hTokens: 4000, OutputTokens: 100}
	base, err := billing.CalculateCost("gpt-6.1-terra", tokens, 1)
	require.NoError(t, err)
	require.False(t, base.LongContextBillingApplied)
	tokens.InputTokens++
	long, err := billing.CalculateCost("gpt-6.1-terra", tokens, 1)
	require.NoError(t, err)
	require.True(t, long.LongContextBillingApplied)
	require.InDelta(t, base.CacheCreationCost*2, long.CacheCreationCost, 1e-12)
	require.InDelta(t, base.OutputCost*1.5, long.OutputCost, 1e-12)

	price := 3e-6
	custom, err := billing.GetModelPricingWithChannel("gpt-6.1-terra", &ChannelModelPricing{CacheWritePrice: &price})
	require.NoError(t, err)
	charged := billing.computeTokenBreakdown(custom, tokens, 1, "default", false)
	require.InDelta(t, 7000*price, charged.CacheCreationCost, 1e-12)
}

func TestOfficialClaudeFastCachePricesAndHaikuBoundary(t *testing.T) {
	data := backupAsFeed(t)
	billing := NewBillingService(&config.Config{}, &PricingService{pricingData: data})
	fast, err := billing.CalculateCostWithServiceTier("claude-opus-5-5", UsageTokens{CacheCreationTokens: 1000, CacheCreation5mTokens: 400, CacheCreation1hTokens: 600}, 1, "fast")
	require.NoError(t, err)
	require.InDelta(t, (400*5e-6+600*8e-6)*2, fast.CacheCreationCost, 1e-12)
	tokens := UsageTokens{InputTokens: 99000, CacheReadTokens: 500, CacheCreationTokens: 500, OutputTokens: 10}
	base, err := billing.CalculateCost("claude-haiku-5-5", tokens, 1)
	require.NoError(t, err)
	require.False(t, base.LongContextBillingApplied)
	tokens.InputTokens++
	long, err := billing.CalculateCost("claude-haiku-5-5", tokens, 1)
	require.NoError(t, err)
	require.True(t, long.LongContextBillingApplied)
	require.InDelta(t, base.CacheReadCost*5, long.CacheReadCost, 1e-12)
	require.InDelta(t, base.CacheCreationCost*5, long.CacheCreationCost, 1e-12)
}
