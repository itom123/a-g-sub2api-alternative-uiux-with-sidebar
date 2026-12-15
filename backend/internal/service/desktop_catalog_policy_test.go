package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestDesktopHintsRetainDenialsRegardlessOfOrder(t *testing.T) {
	const id = "gpt-5.4"
	group := &Group{Platform: PlatformOpenAI}
	target := desktopTarget{platform: PlatformOpenAI, model: id}
	yes, no := true, false
	accounts := []*Account{{Platform: PlatformOpenAI}, {Platform: PlatformOpenAI}}
	snapshots := map[*Account]*UpstreamModelMetadataSnapshot{
		accounts[0]: {Models: map[string]UpstreamModelMetadata{id: {
			DisplayName: "First", Reasoning: &yes, SupportedReasoningLevels: []string{"low", "high"}, InputModalities: []string{"text", "image"},
		}}},
		accounts[1]: {Models: map[string]UpstreamModelMetadata{id: {
			DisplayName: "Second", Reasoning: &no, SupportedReasoningLevels: []string{}, InputModalities: []string{"text"},
		}}},
	}
	now := time.Now()
	results := []pinnedOpenAIModelsResult{
		{account: accounts[0], response: &OpenAIModelsResponse{desktopUntil: now.Add(40 * time.Second),
			Body: []byte(`{"data":[{"id":"gpt-5.4","supports_tools":true,"supports_streaming":true,"reasoning_efforts":["high"],"input_modalities":["text","image"]}]}`)}},
		{account: accounts[1], response: &OpenAIModelsResponse{desktopUntil: now.Add(20 * time.Second),
			Body: []byte(`{"data":[{"id":"gpt-5.4","supports_tools":false,"supports_streaming":false,"reasoning_efforts":[],"input_modalities":["text"]}]}`)}},
	}
	for range 2 {
		h := desktopSavedHints(accounts, id, snapshots, id)
		row := h.project(t.Context(), group, id, target, accounts, false)
		require.Empty(t, row.DisplayName)
		require.False(t, *row.SupportsReasoning)
		require.False(t, *row.SupportsVision)
		require.Equal(t, []string{"text"}, *row.InputModalities)
		require.Equal(t, []string{}, *row.ReasoningEfforts)
		scope := &DesktopCatalogScope{Expires: now.Add(time.Minute)}
		response, _, err := mergeDesktopPinned(group, results, scope)
		require.NoError(t, err)
		require.Equal(t, now.Add(20*time.Second), scope.Expires)
		var pinned struct{ Data []desktopHints }
		require.NoError(t, json.Unmarshal(response.Body, &pinned))
		require.Len(t, pinned.Data, 1)
		require.False(t, *pinned.Data[0].Tools)
		require.False(t, *pinned.Data[0].Streaming)
		require.Equal(t, []string{}, pinned.Data[0].ReasoningEfforts)
		require.Equal(t, []string{"text"}, pinned.Data[0].Input)
		results[0], results[1] = results[1], results[0]
		accounts[0], accounts[1] = accounts[1], accounts[0]
	}
	results[1].response.desktopUntil = now.Add(-time.Second)
	_, _, err := mergeDesktopPinned(group, results, &DesktopCatalogScope{Expires: now.Add(time.Hour)})
	require.Error(t, err)
}

func TestDesktopPinnedIntersectionPrecedesSingleAccountDeduplication(t *testing.T) {
	standard := []byte(`{"data":[{"id":"m","supports_tools":true,"reasoning_efforts":["high"]},{"id":"m","supports_tools":false,"reasoning_efforts":[]}]}`)
	var duplicate bool
	ordinary, err := standardOpenAIModelsBodyWithDuplicates(standard, false, &duplicate)
	require.NoError(t, err)
	require.True(t, duplicate)
	require.Contains(t, string(ordinary), `"supports_tools":true`)
	manifest := []byte(`{"models":[{"slug":"m","supports_tools":false,"supported_reasoning_levels":[]},{"slug":"m","supports_tools":true,"instructions":"PRIVATE"}]}`)
	for _, tc := range []struct {
		body     []byte
		manifest bool
	}{{standard, false}, {manifest, true}} {
		body, err := desktopPinnedRows(nil, [][]byte{tc.body}, tc.manifest)
		require.NoError(t, err)
		require.Contains(t, string(body), `"supports_tools":false`)
		require.Contains(t, string(body), `"reasoning_efforts":[]`)
		require.NotContains(t, string(body), "PRIVATE")
	}
}

func TestDesktopReasoningUsesInheritedPolicyForHintsAndFallback(t *testing.T) {
	const id = "gpt-5.4"
	ctx := WithGlobalReasoningEffortSettings(t.Context(), &GlobalReasoningEffortSettings{
		Enabled: true, Mappings: []ReasoningEffortMapping{{From: "high", To: "deny", MatchType: "exact", Model: id}},
	})
	group := &Group{Platform: PlatformOpenAI, MaxReasoningEffort: "high"}
	target := desktopTarget{platform: PlatformOpenAI, model: id}
	for _, levels := range [][]string{nil, {"low", "medium", "high", "xhigh"}} {
		h := desktopHints{ID: id, ReasoningEfforts: levels, DefaultReasoningEffort: "high"}
		row := h.project(ctx, group, id, target, nil, false)
		require.Equal(t, []string{"low", "medium"}, *row.ReasoningEfforts)
		require.Empty(t, row.DefaultReasoningEffort)
	}
	h := desktopHints{ID: "public", ReasoningEfforts: []string{"high"}}
	row := h.project(ctx, group, "public", target, nil, false)
	require.Equal(t, []string{}, *row.ReasoningEfforts)
	h.ReasoningEfforts = []string{}
	row = h.project(ctx, group, id, target, nil, false)
	require.Equal(t, []string{}, *row.ReasoningEfforts)
	require.Empty(t, group.ReasoningEffortMappings)
}

func TestDesktopPinnedReadWaitsForRefreshAndKeepsSourceExpiry(t *testing.T) {
	svc := &OpenAIGatewayService{}
	req := openAIModelsRequest{accountID: 4, standardModelsList: true}
	key := buildOpenAIModelsCacheKey(req)
	old := &OpenAIModelsResponse{Body: []byte(`{"data":[{"id":"old"}]}`)}
	var deadline time.Time
	ctx := context.WithValue(t.Context(), desktopModelsReadKey{}, &deadline)
	start := time.Now().Add(-20 * time.Second)
	svc.openAIModelsCache.set(key, old, start)
	fail := func(context.Context, string) (*OpenAIModelsResponse, error) {
		return nil, errors.New("unavailable")
	}
	_, err := svc.fetchCachedOpenAIModels(ctx, req, fail, "")
	require.NoError(t, err)
	require.Equal(t, start.Add(openAIModelsCacheTTL), deadline)
	svc.openAIModelsCache.set(key, old, time.Now().Add(-openAIModelsCacheTTL-time.Second))
	_, err = svc.fetchCachedOpenAIModels(ctx, req, fail, "")
	require.Error(t, err)
	fresh := &OpenAIModelsResponse{Body: []byte(`{"data":[{"id":"new"}]}`)}
	body, err := svc.fetchCachedOpenAIModels(ctx, req, func(context.Context, string) (*OpenAIModelsResponse, error) {
		return fresh, nil
	}, "")
	require.NoError(t, err)
	require.Equal(t, fresh.Body, body.Body)
	require.True(t, deadline.After(start.Add(openAIModelsCacheTTL)))
}

type desktopMappedChannel struct{ ChannelRepository }

func (desktopMappedChannel) ListAll(context.Context) ([]Channel, error) {
	return []Channel{{
		ID: 1, GroupIDs: []int64{42}, Status: StatusActive, BillingModelSource: BillingModelSourceUpstream,
		ModelMapping: map[string]map[string]string{PlatformOpenAI: {"public": "gpt-5.4"}},
	}}, nil
}

func (desktopMappedChannel) GetGroupPlatforms(context.Context, []int64) (map[int64]string, error) {
	return map[int64]string{42: PlatformOpenAI}, nil
}

func TestDesktopChannelSelectsMappedAccountsAndHidesEmployeeRates(t *testing.T) {
	in, out := 1e-6, 2e-6
	group := &Group{ID: 42, Platform: PlatformOpenAI, RateMultiplier: 1, Status: StatusActive, Hydrated: true,
		ModelPricing: []ChannelModelPricing{{Models: []string{"gpt-5-mini"}, BillingMode: BillingModeToken, InputPrice: &in, OutputPrice: &out}},
	}
	key := &APIKey{ID: 8, UserID: 9, GroupID: &group.ID, Group: group, Status: StatusActive}
	channel := NewChannelService(desktopMappedChannel{}, nil, nil, nil, nil)
	billing := NewBillingService(&config.Config{}, nil)
	openAI := &OpenAIGatewayService{billingService: billing, channelService: channel, resolver: NewModelPricingResolver(channel, billing),
		userGroupRateResolver: newUserGroupRateResolver(&userGroupRateResolverRepoStub{}, nil, time.Minute, nil, "")}
	a := desktopAccount(PlatformOpenAI, "public")
	b := desktopAccount(PlatformOpenAI, "gpt-5.4")
	b.Credentials["model_mapping"] = map[string]any{"gpt-5.4": "gpt-5-mini"}
	b.Extra = map[string]any{UpstreamModelMetadataExtraKey: map[string]any{"models": map[string]any{
		"gpt-5-mini": map[string]any{"reasoning": false, "display_name": "PRIVATE_TARGET"},
	}}}
	source := &desktopModelSource{accounts: []Account{a, b}}
	pricer := desktopPricer{key: key, gateway: &GatewayService{}, openAI: openAI, visibility: &ProviderPricingVisibility{}, now: time.Now()}
	target := desktopTarget{platform: PlatformOpenAI, model: "public"}
	mapping, accounts, show, err := pricer.route(t.Context(), source, target)
	require.NoError(t, err)
	require.True(t, show)
	require.Equal(t, "gpt-5.4", mapping.MappedModel)
	require.Len(t, accounts, 1)
	require.Same(t, &source.accounts[1], accounts[0])
	hints := desktopSavedHints(accounts, "public", make(map[*Account]*UpstreamModelMetadataSnapshot), mapping.MappedModel)
	require.False(t, *hints.Reasoning)
	require.Empty(t, hints.DisplayName)
	price, visible := pricer.price(t.Context(), "public", target, mapping, accounts)
	require.True(t, visible)
	require.Equal(t, "effective", price.Status)
	require.Equal(t, "1", price.Rates[0].Amount)
	require.Equal(t, "2", price.Rates[1].Amount)
	pricer.scope = &DesktopCatalogScope{EmployeeID: "employee"}
	price, visible = pricer.price(t.Context(), "public", target, mapping, accounts)
	require.True(t, visible)
	require.Equal(t, desktopPrice("hidden"), price)
}

func TestDesktopFastBillingMatchesMissingTierAndWaiver(t *testing.T) {
	in, out, fast := 2.5e-6, 15e-6, 2.0
	group := &Group{ID: 7, Platform: PlatformOpenAI, Status: StatusActive, Hydrated: true, ForceOpenAIFast: true, RateMultiplier: 1,
		ModelPricing: []ChannelModelPricing{{Models: []string{"gpt-5.4"}, BillingMode: BillingModeToken, InputPrice: &in, OutputPrice: &out, FastMultiplier: &fast}}}
	billing := NewBillingService(&config.Config{}, nil)
	p := desktopPricer{key: &APIKey{UserID: 14, Group: group, GroupID: &group.ID}, gateway: &GatewayService{},
		visibility: &ProviderPricingVisibility{}, now: time.Now(), openAI: &OpenAIGatewayService{
			billingService: billing, resolver: NewModelPricingResolver(nil, billing),
			userGroupRateResolver: newUserGroupRateResolver(&userGroupRateResolverRepoStub{}, nil, time.Minute, nil, ""),
		}}
	oauth := &Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	api := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	quote := func(account *Account) desktopPricing {
		t.Helper()
		price, visible := p.price(t.Context(), "gpt-5.4", desktopTarget{platform: PlatformOpenAI, model: "gpt-5.4"},
			ChannelMappingResult{MappedModel: "gpt-5.4"}, []*Account{account})
		require.True(t, visible)
		return price
	}
	tier, ok := p.chatBillingTier(t.Context(), oauth, "gpt-5.4")
	require.True(t, ok)
	require.Equal(t, "priority", tier)
	expensive := quote(oauth)
	require.Equal(t, "effective", expensive.Status)
	require.Equal(t, "5", expensive.Rates[0].Amount)
	require.Equal(t, "30", expensive.Rates[1].Amount)
	_, ok = p.chatBillingTier(t.Context(), api, "gpt-5.4")
	require.False(t, ok)
	require.Equal(t, desktopPrice("variable"), quote(api))
	group.FreeOpenAIFast = true
	waived := quote(oauth)
	require.Equal(t, "effective", waived.Status)
	require.Equal(t, "2.5", waived.Rates[0].Amount)
	require.Equal(t, "15", waived.Rates[1].Amount)
	tier, ok = p.chatBillingTier(t.Context(), api, "gpt-5.4")
	require.True(t, ok)
	require.Empty(t, tier)
	group.ForceOpenAIFast, group.FreeOpenAIFast = false, false
	p.openAI.settingService = &SettingService{}
	ctx := withOpenAIFastPolicyContext(t.Context(), &OpenAIFastPolicySettings{Rules: []OpenAIFastPolicyRule{{
		ServiceTier: OpenAIFastTierMissing, Action: OpenAIFastPolicyActionForcePriority, Scope: "all", UserIDs: []int64{14},
	}}})
	tier, ok = p.chatBillingTier(ctx, oauth, "gpt-5.4")
	require.True(t, ok)
	require.Equal(t, "priority", tier)
	p.key.UserID = 15
	tier, ok = p.chatBillingTier(ctx, oauth, "gpt-5.4")
	require.True(t, ok)
	require.Empty(t, tier)
}
