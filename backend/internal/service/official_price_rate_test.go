//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

var (
	// A Thursday. DeepSeek's peak hours are 01:00-04:00 and 06:00-10:00 UTC.
	officialPriceOffPeak = time.Date(2026, time.December, 24, 12, 0, 0, 0, time.UTC)
	officialPricePeak    = time.Date(2026, time.December, 24, 2, 0, 0, 0, time.UTC)
)

// officialPriceGroup carries every multiplier a group can have, all different from 1.
func officialPriceGroup() *Group {
	return &Group{
		ID: 23, Platform: PlatformComposite, RateMultiplier: 0.225, SubscriptionType: SubscriptionTypeSubscription,
		PeakRateEnabled: true, PeakStart: "00:00", PeakEnd: "23:59", PeakRateMultiplier: 3,
		ImageRateIndependent: true, ImageRateMultiplier: 0.5,
		VideoRateIndependent: true, VideoRateMultiplier: 0.5,
	}
}

type officialPriceCase struct {
	name, platform, requested, served string
	pricingAt                         time.Time
	total                             float64 // provider's price of 1000 input, 500 output, 1000 cache-read tokens; 0 = only the rate is checked
	discounted                        bool
}

func officialPriceCases() []officialPriceCase {
	const flash = 1000*1.5e-7 + 500*6e-7 + 1000*3e-9
	return []officialPriceCase{
		{"deepseek", PlatformDeepseek, "deepseek-flash", "deepseek-flash", officialPriceOffPeak, flash, false},
		{"deepseek peak hours", PlatformDeepseek, "deepseek-flash", "deepseek-flash", officialPricePeak, 2 * flash, false},
		{"claude name answered by deepseek", PlatformDeepseek, "claude-haiku-5-5", "deepseek-flash", officialPriceOffPeak, flash, false},
		{"kimi", PlatformKimi, "kimi-k3", "kimi-k3", officialPriceOffPeak, 0, false},
		{"another real provider", PlatformZhipu, "glm-5.3", "glm-5.3", officialPriceOffPeak, 0, true},
		{"subscription account", PlatformOpenAI, "gpt-5.4", "gpt-5.4", officialPriceOffPeak, 0, true},
	}
}

func requireOfficialPriceLog(t *testing.T, tc officialPriceCase, log *UsageLog, charged float64) {
	t.Helper()
	require.NotNil(t, log)
	require.Positive(t, log.TotalCost)
	if tc.total > 0 {
		require.InDelta(t, tc.total, log.TotalCost, 1e-15)
	}
	if tc.discounted {
		require.InDelta(t, 0.9, log.RateMultiplier, 1e-12, "personal rate 0.3 x peak 3")
		require.InDelta(t, log.TotalCost*0.9, log.ActualCost, 1e-15)
		return
	}
	require.Equal(t, 1.0, log.RateMultiplier)
	require.Equal(t, log.TotalCost, log.ActualCost, "exactly x1.0")
	require.Equal(t, log.TotalCost, charged)
}

func TestOfficialPriceProvidersBillAtExactlyOne(t *testing.T) {
	personal := 0.3
	for _, tc := range officialPriceCases() {
		t.Run("openai gateway/"+tc.name, func(t *testing.T) {
			usageRepo, userRepo := &openAIRecordUsageLogRepoStub{inserted: true}, &openAIRecordUsageUserRepoStub{}
			svc := newOpenAIRecordUsageServiceForTest(usageRepo, userRepo, &openAIRecordUsageSubRepoStub{}, &openAIUserGroupRateRepoStub{rate: &personal})
			svc.resolver = NewModelPricingResolver(nil, svc.billingService)
			group := officialPriceGroup()
			require.NoError(t, svc.RecordUsage(context.Background(), &OpenAIRecordUsageInput{
				Result: &OpenAIForwardResult{
					RequestID: "official_price_openai", Model: tc.requested, UpstreamModel: tc.served, BillingModel: tc.served,
					Usage: OpenAIUsage{InputTokens: 2000, OutputTokens: 500, CacheReadInputTokens: 1000},
				},
				APIKey: &APIKey{ID: 1, GroupID: &group.ID, Group: group}, User: &User{ID: 28},
				Account: &Account{ID: 11, Platform: tc.platform, Type: AccountTypeAPIKey}, PricingAt: tc.pricingAt,
			}))
			requireOfficialPriceLog(t, tc, usageRepo.lastLog, userRepo.lastAmount)
		})
		t.Run("gateway/"+tc.name, func(t *testing.T) {
			usageRepo, userRepo := &openAIRecordUsageLogRepoStub{inserted: true}, &openAIRecordUsageUserRepoStub{}
			svc := newGatewayRecordUsageServiceForTest(usageRepo, userRepo, &openAIRecordUsageSubRepoStub{})
			svc.resolver = NewModelPricingResolver(nil, svc.billingService)
			svc.userGroupRateResolver = newUserGroupRateResolver(&openAIUserGroupRateRepoStub{rate: &personal}, nil, time.Minute, nil, "test")
			group := officialPriceGroup()
			input := &RecordUsageInput{
				Result: &ForwardResult{
					RequestID: "official_price_gateway", Model: tc.requested, UpstreamModel: tc.served,
					Usage: ClaudeUsage{InputTokens: 1000, OutputTokens: 500, CacheReadInputTokens: 1000},
				},
				APIKey: &APIKey{ID: 1, GroupID: &group.ID, Group: group}, User: &User{ID: 28},
				Account: &Account{ID: 11, Platform: tc.platform, Type: AccountTypeAPIKey}, PricingAt: tc.pricingAt,
			}
			require.NoError(t, svc.RecordUsage(context.Background(), input))
			requireOfficialPriceLog(t, tc, usageRepo.lastLog, userRepo.lastAmount)
			require.Equal(t, usageRepo.lastLog.ActualCost, svc.QuoteUsageCost(context.Background(), input), "a quote equals the charge")
		})
	}
}

func TestInflightEstimate_OfficialPriceProvidersHoldAtOne(t *testing.T) {
	svc := newInflightEstimateGateway(t, nil)
	req := InflightEstimateRequest{Model: "deepseek-flash", BodyBytes: 4000, MaxTokens: 1000}
	hold := func(ctx context.Context, group *Group) float64 {
		t.Helper()
		estimate, priced := svc.EstimateInflightReservation(ctx, &APIKey{User: &User{ID: 1}, GroupID: &group.ID, Group: group}, req)
		require.True(t, priced)
		return estimate
	}
	background := context.Background()
	full := hold(background, &Group{ID: 1, Platform: PlatformAnthropic, RateMultiplier: 1})
	composite := &Group{ID: 23, Platform: PlatformComposite, RateMultiplier: 0.225}

	require.InDelta(t, full, hold(WithResolvedTargetPlatform(background, PlatformDeepseek), composite), 1e-15)
	require.InDelta(t, full, hold(WithResolvedTargetPlatform(background, PlatformKimi), composite), 1e-15)
	require.InDelta(t, full, hold(background, &Group{ID: 2, Platform: PlatformDeepseek, RateMultiplier: 0.2}), 1e-15)
	require.InDelta(t, full*0.225, hold(WithResolvedTargetPlatform(background, PlatformOpenAI), composite), 1e-15)
}

func TestDesktopCatalogShowsOfficialPriceProvidersAtOne(t *testing.T) {
	input, output, flatFlex := 2e-6, 6e-6, 1.0
	amounts := func(platform string) []string {
		t.Helper()
		account := desktopAccount(platform, "unit-token")
		p := desktopPolicyFixture(nil, account)
		p.key.Group.Platform, p.scope.Platform = PlatformComposite, PlatformComposite
		p.key.Group.RateMultiplier = 0.225
		p.key.Group.ModelPricing = []ChannelModelPricing{{Models: []string{"unit-token"}, BillingMode: BillingModeToken, InputPrice: &input, OutputPrice: &output, FlexMultiplier: &flatFlex}}
		price, show := p.price(t.Context(), "unit-token", desktopTarget{platform: platform, model: "unit-token"}, ChannelMappingResult{MappedModel: "unit-token"}, []*Account{&account})
		require.True(t, show)
		require.Equal(t, "effective", price.Status)
		return []string{price.Rates[0].Amount, price.Rates[1].Amount}
	}
	require.Equal(t, []string{"2", "6"}, amounts(PlatformDeepseek))
	require.Equal(t, []string{"2", "6"}, amounts(PlatformKimi))
	require.Equal(t, []string{"0.45", "1.35"}, amounts(PlatformZhipu))
}
