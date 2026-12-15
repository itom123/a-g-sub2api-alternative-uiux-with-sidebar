package service

import (
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestDesktopCatalogRevisionExpiryAndManagedIntegrity(t *testing.T) {
	now := time.Now().UTC().Add(time.Minute).Truncate(time.Minute)
	scope := &DesktopCatalogScope{
		UserID: 24, KeyID: 25, GroupID: 26, DeviceID: strings.Repeat("f", 32), Platform: PlatformComposite,
		EmployeeID: "cde924db-7d6f-46bf-be84-1ac3da1c0712", Expires: now.Add(28 * time.Second),
	}
	group := &Group{ID: scope.GroupID, Platform: scope.Platform, Status: StatusActive}
	key := &APIKey{ID: scope.KeyID, UserID: scope.UserID, GroupID: &group.ID, Group: group, Status: StatusActive}
	a := desktopAccount(PlatformOpenAI, "public-v1", "gpt-image-1")
	repo := &desktopCatalogRepo{schedulable: []Account{a}, configured: []Account{a}}
	svc := &GatewayService{accountRepo: repo}
	read := func(name string, images bool, observed time.Time) desktopReply {
		t.Helper()
		body, err := svc.DesktopCatalog(t.Context(), nil, key, scope, name, images, nil, nil, observed)
		require.NoError(t, err)
		clean, err := scope.ManagedResponse(body)
		require.NoError(t, err)
		require.Equal(t, body, clean)
		var reply desktopReply
		require.NoError(t, json.Unmarshal(body, &reply))
		require.NotContains(t, string(body), "key_id")
		require.NotContains(t, string(body), "user_id")
		require.Regexp(t, "^[0-9a-f]{64}$", reply.Catalog.Revision)
		return reply
	}
	first := read("Team", false, now)
	require.Len(t, first.Data, 1)
	require.Equal(t, "managed", first.Data[0].OwnedBy)
	require.Equal(t, "public-v1", first.Data[0].ID)
	require.Equal(t, desktopPrice("hidden"), first.Data[0].Pricing)
	require.Equal(t, now.Format(desktopTimeLayout), first.Catalog.ObservedAt)
	require.Equal(t, scope.Expires.Format(desktopTimeLayout), first.Catalog.ValidUntil)
	require.Equal(t, first.Catalog.Revision, read("Team", false, now.Add(time.Second)).Catalog.Revision)
	require.NotEqual(t, first.Catalog.Revision, read("团队", false, now).Catalog.Revision)
	group.AllowImageGeneration = true
	second := read("Team", true, now)
	require.NotEqual(t, first.Catalog.Revision, second.Catalog.Revision)
	require.Len(t, second.Data, 2)
	require.Equal(t, []string{"/v1/images/generations"}, second.Data[1].SupportedEndpoints)
	require.True(t, *second.Data[1].SupportsImageGeneration)
	require.Equal(t, []string{"image"}, *second.Data[1].OutputModalities)
	require.Equal(t, 4, repo.queries)
	group.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"gpt-image-1"}}
	require.Len(t, read("Team", true, now).Data, 1)
	require.Equal(t, []desktopRow{}, read("Team", false, now).Data)
	_, err := scope.encode(group, "Team", []desktopRow{}, scope.Expires)
	require.Error(t, err)
	scope.Expires = time.Now().Add(-time.Second)
	require.False(t, scope.Matches(key, group.Platform))
}

func TestDesktopCatalogRejectsTruncationAndHostileHints(t *testing.T) {
	now := time.Now().Add(time.Minute).Truncate(time.Minute)
	group := &Group{ID: 35, Status: StatusActive, Platform: PlatformOpenAI, MaxReasoningEffort: "medium"}
	group.CodexModelsManifestConfig.Enabled = true
	key := &APIKey{ID: 1, UserID: 2, GroupID: &group.ID, Group: group, Status: StatusActive}
	scope := &DesktopCatalogScope{KeyID: 1, UserID: 2, GroupID: 35, Platform: PlatformOpenAI, Expires: now.Add(time.Hour)}
	svc := &GatewayService{accountRepo: &desktopCatalogRepo{}}
	get := func(raw string) ([]byte, error) {
		return svc.DesktopCatalog(t.Context(), nil, key, scope, "Group", false, []byte(raw), nil, now)
	}
	for _, raw := range []string{`{"data":null}`, `{"data":[{}]}`, `{"data":[{"id":"bad *"}]}`,
		`{"data":[{"id":"m"},{"id":"m"}]}`, `{"data":[{"id":"m","supports_tools":"false"}]}`} {
		_, err := get(raw)
		require.Error(t, err)
	}
	rows := make([]desktopHints, 501)
	for i := range rows {
		rows[i].ID = "row-" + time.Unix(int64(i), 0).UTC().Format("150405")
	}
	oversize, err := json.Marshal(map[string]any{"data": rows})
	require.NoError(t, err)
	_, err = get(string(oversize))
	require.Error(t, err)
	body, err := get(`{"data":[{"id":"V:1@a","supports_tools":false,"display_name":"\u202eBAD",
		"reasoning_efforts":["none","low","medium","high","bogus"],"default_reasoning_effort":"high",
		"context_window":-1,"max_output_tokens":100000001,"supports_vision":false,"input_modalities":["text","script"]},
		{"id":"v:1@a","supports_reasoning":false,"reasoning_efforts":["low"]}]}`)
	require.NoError(t, err)
	var reply desktopReply
	require.NoError(t, json.Unmarshal(body, &reply))
	require.Len(t, reply.Data, 2)
	require.Empty(t, reply.Data[0].DisplayName)
	require.Empty(t, reply.Data[0].DefaultReasoningEffort)
	require.Equal(t, []string{"none", "low", "medium"}, *reply.Data[0].ReasoningEfforts)
	require.Equal(t, []string{"text"}, *reply.Data[0].InputModalities)
	require.False(t, *reply.Data[0].SupportsVision)
	require.False(t, *reply.Data[0].SupportsTools)
	require.Empty(t, *reply.Data[1].ReasoningEfforts)
	require.NotContains(t, string(body), "context_window")
	require.NotContains(t, string(body), "max_output_tokens")
	require.Empty(t, desktopCatalogLabel(strings.Repeat("😀", 76)))
	require.Empty(t, desktopCatalogLabel("<b>bad</b>"))
	require.Equal(t, now.UTC().Add(time.Minute).Format(desktopTimeLayout), reply.Catalog.ValidUntil)
}

func TestDesktopUnitDisclosureUsesSettlementPrices(t *testing.T) {
	// Synthetic inputs to the actual billing resolver. A user replacement
	// rate, a peak subscription factor and independent image pricing differ.
	input, output, read, write, request, image, user := 2e-6, 6e-6, 0.5e-6, 3e-6, 0.4, 0.25, 1.5
	flatFlex := 1.0
	group := &Group{
		ID: 7, Platform: PlatformOpenAI, RateMultiplier: 12, SubscriptionType: SubscriptionTypeSubscription,
		PeakRateEnabled: true, PeakStart: "00:00", PeakEnd: "23:59", PeakRateMultiplier: 2,
		ImageRateIndependent: true, ImageRateMultiplier: 4, ImagePrice1K: &image, ImageCountBilling: true,
		ModelPricing: []ChannelModelPricing{
			{Models: []string{"unit-token"}, BillingMode: BillingModeToken, InputPrice: &input, OutputPrice: &output, CacheReadPrice: &read, CacheWritePrice: &write, FlexMultiplier: &flatFlex},
			{Models: []string{"unit-request"}, BillingMode: BillingModePerRequest, PerRequestPrice: &request},
		},
	}
	rateRepo := &userGroupRateResolverRepoStub{rate: &user}
	billing := NewBillingService(&config.Config{}, nil)
	openAI := &OpenAIGatewayService{
		billingService: billing, resolver: NewModelPricingResolver(nil, billing),
		userGroupRateResolver: newUserGroupRateResolver(rateRepo, nil, time.Minute, nil, ""),
	}
	key := &APIKey{ID: 31, UserID: 9, Group: group, GroupID: &group.ID}
	pricer := desktopPricer{
		key: key, gateway: &GatewayService{}, openAI: openAI, visibility: &ProviderPricingVisibility{},
		now: time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC),
	}
	account := desktopAccount(PlatformOpenAI, "unit-token", "unit-request", "unit-unknown", "gpt-image-1")
	price := func(id string, media bool) desktopPricing {
		t.Helper()
		got, show := pricer.price(t.Context(), id, desktopTarget{platform: PlatformOpenAI, model: id, image: media}, ChannelMappingResult{MappedModel: id}, []*Account{&account})
		require.True(t, show)
		return got
	}
	require.Equal(t, desktopPrice("unavailable"), price("unit-unknown", false))
	require.Equal(t, desktopPricing{"effective", "USD", []desktopRate{
		{"input", "million_tokens", "6", ""}, {"output", "million_tokens", "18", ""},
		{"cache_read", "million_tokens", "1.5", ""}, {"cache_write", "million_tokens", "9", ""},
	}}, price("unit-token", false))
	require.Equal(t, []desktopRate{{"request", "request", "1.2", ""}}, price("unit-request", false).Rates)
	require.Equal(t, []desktopRate{{"image", "image", "1", "1K"}}, price("gpt-image-1", true).Rates)
	require.Equal(t, 1, rateRepo.calls)
	zero := 0.0
	group.ModelPricing[1].PerRequestPrice = &zero
	require.Equal(t, []desktopRate{{"request", "request", "0", ""}}, price("unit-request", false).Rates)
	group.ModelPricing[1].PerRequestPrice = nil
	require.Equal(t, desktopPrice("unavailable"), price("unit-request", false))
	group.ModelPricing[1].PerRequestPrice = &request
	group.ModelPricing[0].ReasoningEffortMultipliers = map[string]float64{"high": 2}
	require.Equal(t, desktopPrice("variable"), price("unit-token", false))
	group.ModelPricing[0].ReasoningEffortMultipliers = nil
	group.ModelPricing[0].OutputPrice = nil
	require.Equal(t, desktopPrice("unavailable"), price("unit-token", false))
	pricer.visibility.HiddenProviders = []string{PlatformOpenAI}
	require.Equal(t, desktopPrice("hidden"), price("unit-request", false))
	pricer.visibility = &ProviderPricingVisibility{}
	openAI.userGroupRateResolver = newUserGroupRateResolver(&userGroupRateResolverRepoStub{err: errors.New("unavailable")}, nil, time.Minute, nil, "")
	require.Equal(t, desktopPrice("unavailable"), price("unit-request", false))
}

func TestDesktopChannelSecondBoundaryAndDecimalSafety(t *testing.T) {
	now := time.Date(2026, 12, 15, 12, 0, 5, 500000000, time.UTC)
	scope := &DesktopCatalogScope{Expires: now.Add(time.Minute)}
	pricer := desktopPricer{now: now, scope: scope}
	schedule := &ChannelTimePricing{Timezone: "UTC", Periods: []ChannelTimePricingPeriod{
		{StartTime: "12:00:08", EndTime: "12:02:01", Multiplier: 2},
	}}
	require.True(t, pricer.limitTimePricing(schedule))
	require.Equal(t, now.Truncate(time.Second).Add(3*time.Second), scope.Expires)
	billing := NewBillingService(&config.Config{}, nil)
	resolver := NewModelPricingResolver(nil, billing)
	in, out := 1e-6, 2e-6
	card := &ChannelModelPricing{BillingMode: BillingModeToken, InputPrice: &in, OutputPrice: &out, TimePricing: schedule}
	input := CostInput{
		Ctx: t.Context(), Model: "unit-channel", Resolver: resolver, PricingAt: now, RateMultiplier: 3,
		Resolved: resolver.resolveConfiguredPricing(card, "unit-channel", PricingSourceChannel),
	}
	require.Equal(t, []desktopRate{{"input", "million_tokens", "3", ""}, {"output", "million_tokens", "6", ""}}, desktopTokenPrice(billing, input).Rates)
	input.PricingAt = scope.Expires
	require.Equal(t, []desktopRate{{"input", "million_tokens", "6", ""}, {"output", "million_tokens", "12", ""}}, desktopTokenPrice(billing, input).Rates)
	input.Resolved.longContextPricingEnabled = true
	input.Resolved.Intervals = []PricingInterval{{MinTokens: 1000, OutputPrice: &out}}
	require.Equal(t, desktopPrice("variable"), desktopTokenPrice(billing, input))
	for _, value := range []float64{-1, math.Inf(1), math.NaN(), 1e-60} {
		p := desktopPrice("effective")
		require.False(t, p.add("request", "request", "", value))
		require.Empty(t, p.Rates)
	}
}
