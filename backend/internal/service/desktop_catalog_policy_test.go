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
		ModelMapping: map[string]map[string]string{PlatformOpenAI: {"public": "gpt-5.4", "gpt-image-1": "gpt-image-2"}},
	}}, nil
}

func (desktopMappedChannel) GetGroupPlatforms(context.Context, []int64) (map[int64]string, error) {
	return map[int64]string{42: PlatformOpenAI}, nil
}

func TestDesktopChannelSelectsMappedAccountsAndHidesEmployeeRates(t *testing.T) {
	in, out, flatFlex := 1e-6, 2e-6, 1.0
	group := &Group{ID: 42, Platform: PlatformOpenAI, RateMultiplier: 1, Status: StatusActive, Hydrated: true,
		ModelPricing: []ChannelModelPricing{{Models: []string{"gpt-5-mini"}, BillingMode: BillingModeToken, InputPrice: &in, OutputPrice: &out, FlexMultiplier: &flatFlex}},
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
	tier, ok := p.chatOutboundTier(t.Context(), oauth, "gpt-5.4")
	require.True(t, ok)
	require.Equal(t, "priority", tier)
	for _, tc := range []struct {
		observed string
		in, out  float64
	}{
		{"", 5, 30}, {"default", 5, 30}, {"priority", 5, 30}, {"fast", 5, 30},
		{"scale", 2.5, 15}, {"flex", 1.25, 7.5},
	} {
		input := CostInput{
			Ctx: t.Context(), Model: "gpt-5.4", Group: group, GroupID: &group.ID, Resolver: p.openAI.resolver,
			ServiceTier: p.customerTier(oauth, tier, normalizeObservedOpenAIServiceTier(tc.observed)), RateMultiplier: 1,
		}
		input.Tokens = UsageTokens{InputTokens: 1_000_000}
		cost, err := billing.CalculateCostUnified(input)
		require.NoError(t, err)
		require.InDelta(t, tc.in, cost.ActualCost, 1e-10, "observed %q", tc.observed)
		input.Tokens = UsageTokens{OutputTokens: 1_000_000}
		cost, err = billing.CalculateCostUnified(input)
		require.NoError(t, err)
		require.InDelta(t, tc.out, cost.ActualCost, 1e-10, "observed %q", tc.observed)
	}
	require.Equal(t, desktopPrice("variable"), quote(oauth))
	require.Equal(t, desktopPrice("variable"), quote(api))
	flat := 1.0
	group.ModelPricing[0].FlexMultiplier = &flat
	require.Equal(t, desktopPrice("variable"), quote(oauth), "scale alone can lower Fast")
	group.FreeOpenAIFast = true
	waived := quote(oauth)
	require.Equal(t, "effective", waived.Status)
	require.Equal(t, "2.5", waived.Rates[0].Amount)
	require.Equal(t, "15", waived.Rates[1].Amount)
	require.Equal(t, waived, quote(api))
	group.ModelPricing[0].FlexMultiplier = nil
	require.Equal(t, desktopPrice("variable"), quote(oauth), "waiver does not cancel flex")
	require.Equal(t, desktopPrice("variable"), quote(api))
	group.ForceOpenAIFast, group.FreeOpenAIFast = false, false
	require.Equal(t, desktopPrice("variable"), quote(oauth), "omitted request tier can settle as flex")
	require.Equal(t, desktopPrice("variable"), quote(api))
	group.ModelPricing[0].FlexMultiplier = &flat
	require.Equal(t, waived, quote(oauth))
	p.openAI.settingService = &SettingService{}
	ctx := withOpenAIFastPolicyContext(t.Context(), &OpenAIFastPolicySettings{Rules: []OpenAIFastPolicyRule{{
		ServiceTier: OpenAIFastTierMissing, Action: OpenAIFastPolicyActionForcePriority, Scope: "all", UserIDs: []int64{14},
	}}})
	tier, ok = p.chatOutboundTier(ctx, oauth, "gpt-5.4")
	require.True(t, ok)
	require.Equal(t, "priority", tier)
	p.key.UserID = 15
	tier, ok = p.chatOutboundTier(ctx, oauth, "gpt-5.4")
	require.True(t, ok)
	require.Empty(t, tier)
}

func desktopPolicyFixture(channel *ChannelService, accounts ...Account) *desktopPricer {
	now := time.Now().UTC().Add(time.Minute).Truncate(time.Minute)
	group := &Group{ID: 42, Platform: PlatformOpenAI, RateMultiplier: 1, Status: StatusActive, Hydrated: true}
	billing := NewBillingService(&config.Config{}, nil)
	return &desktopPricer{
		now: now, visibility: &ProviderPricingVisibility{},
		key:     &APIKey{ID: 8, UserID: 9, GroupID: &group.ID, Group: group, Status: StatusActive},
		scope:   &DesktopCatalogScope{KeyID: 8, UserID: 9, GroupID: group.ID, Platform: group.Platform, Expires: now.Add(time.Minute)},
		gateway: &GatewayService{accountRepo: &desktopCatalogRepo{schedulable: accounts, configured: accounts}},
		openAI: &OpenAIGatewayService{
			channelService: channel, billingService: billing, resolver: NewModelPricingResolver(channel, billing),
			userGroupRateResolver: newUserGroupRateResolver(&userGroupRateResolverRepoStub{}, nil, time.Minute, nil, ""),
		},
	}
}

func TestDesktopPinnedRemapKeepsFilteredPublicDenials(t *testing.T) {
	a := desktopAccount(PlatformOpenAI)
	a.Credentials["model_mapping"] = map[string]any{"public": "gpt-5.4", "gpt-5.4": "gpt-5.4"}
	p := desktopPolicyFixture(NewChannelService(desktopMappedChannel{}, nil, nil, nil, nil), a)
	group := p.key.Group
	group.CodexModelsManifestConfig.Enabled = true
	group.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"public"}}
	body := []byte(`{"data":[{"id":"gpt-5.4","supports_tools":false,"supports_streaming":false,"supports_reasoning":false,
		"supports_image_generation":false,"input_modalities":[],"output_modalities":[],"reasoning_efforts":[]}]}`)
	aliases, err := projectAccountModelsBody(body, &a, group, false)
	require.NoError(t, err)
	pinned, err := desktopPinnedRows(group, [][]byte{aliases}, false)
	require.NoError(t, err)
	require.NotContains(t, string(pinned), "gpt-5.4")
	result, err := p.gateway.DesktopCatalog(t.Context(), p.openAI, p.key, p.scope, "Group", false, pinned, nil, p.now)
	require.NoError(t, err)
	require.NotContains(t, string(result), "gpt-5.4")
	var reply desktopReply
	require.NoError(t, json.Unmarshal(result, &reply))
	require.Len(t, reply.Data, 1)
	row := reply.Data[0]
	require.Equal(t, "public", row.ID)
	for _, flag := range []*bool{row.SupportsTools, row.SupportsVision, row.SupportsStreaming, row.SupportsImageGeneration, row.SupportsReasoning} {
		require.NotNil(t, flag)
		require.False(t, *flag)
	}
	require.Equal(t, []string{}, *row.InputModalities)
	require.Equal(t, []string{}, *row.OutputModalities)
	require.Equal(t, []string{}, *row.ReasoningEfforts)
}

func TestDesktopMappedHintsOnlyNarrowAndBoundBothContextKeys(t *testing.T) {
	yes, no := true, false
	public := desktopHints{ID: "public", Tools: &no, Streaming: &yes, Input: []string{"text"}, ReasoningEfforts: []string{}, ContextWindow: 128000}
	target := desktopHints{ID: "gpt-5.4", Tools: &yes, Vision: &yes, Input: []string{"text", "image"}, ReasoningEfforts: []string{"high"}, MaxContextWindow: 32000}
	for _, h := range []desktopHints{restrictMappedDesktopHints(target, public), intersectDesktopHints(public, target), intersectDesktopHints(target, public)} {
		row := h.project(t.Context(), &Group{Platform: PlatformOpenAI}, "public", desktopTarget{platform: PlatformOpenAI, model: "gpt-5.4"}, nil, false)
		require.False(t, *row.SupportsTools)
		require.False(t, *row.SupportsVision)
		require.Equal(t, []string{"text"}, *row.InputModalities)
		require.Equal(t, []string{}, *row.ReasoningEfforts)
		require.EqualValues(t, 32000, row.ContextWindow)
		require.EqualValues(t, 32000, row.MaxContextWindow)
	}
	unknown := restrictMappedDesktopHints(desktopHints{}, public)
	require.Nil(t, unknown.Streaming)
	require.False(t, *unknown.Tools)
	require.Equal(t, []string{}, unknown.Input)
	require.Equal(t, []string{}, unknown.ReasoningEfforts)
}

func TestDesktopEndpointSpecificBillingAndSelection(t *testing.T) {
	first, second := 0.20, 0.10
	images := desktopAccount(PlatformOpenAI)
	images.Credentials["model_mapping"] = map[string]any{"gpt-image-1": "gpt-image-2"}
	target := desktopTarget{platform: PlatformOpenAI, model: "gpt-image-1", image: true}
	source := &desktopModelSource{accounts: []Account{images, desktopAccount(PlatformOpenAI, "gpt-image-2")}}
	for _, channel := range []*ChannelService{nil, NewChannelService(desktopMappedChannel{}, nil, nil, nil, nil)} {
		p := desktopPolicyFixture(channel)
		p.key.Group.ImageCountBilling = true
		p.key.Group.AllowImageGeneration = true
		p.key.Group.ModelPricing = []ChannelModelPricing{
			{Models: []string{"gpt-image-1"}, BillingMode: BillingModeImage, PerRequestPrice: &first},
			{Models: []string{"gpt-image-2"}, BillingMode: BillingModeImage, PerRequestPrice: &second},
		}
		mapping, accounts, ok, err := p.route(t.Context(), source, target)
		require.NoError(t, err)
		require.True(t, ok)
		require.Len(t, accounts, 1)
		require.Same(t, &source.accounts[0], accounts[0])
		want := "0.2"
		if channel != nil {
			require.Equal(t, "gpt-image-2", mapping.MappedModel)
			want = "0.1"
		}
		price, show := p.price(t.Context(), target.model, target, mapping, accounts)
		require.True(t, show)
		require.Equal(t, "effective", price.Status)
		require.Len(t, price.Rates, 3)
		for _, rate := range price.Rates {
			require.Equal(t, want, rate.Amount)
		}
		mapping.BillingModelSource = BillingModelSourceRequested
		price, _ = p.price(t.Context(), target.model, target, mapping, accounts)
		require.Equal(t, "0.2", price.Rates[0].Amount)
		mapping.BillingModelSource = BillingModelSourceResponse
		price, _ = p.price(t.Context(), target.model, target, mapping, accounts)
		require.Equal(t, desktopPrice("variable"), price)
	}

	a := desktopAccount(PlatformOpenAI)
	a.Extra = map[string]any{"openai_passthrough": true, "openai_passthrough_model_filter": true}
	a.Credentials["model_mapping"] = map[string]any{"public": "gpt-5.4"}
	p := desktopPolicyFixture(nil, a)
	p.key.Group.ModelPricing = []ChannelModelPricing{
		{Models: []string{"public"}, BillingMode: BillingModePerRequest, PerRequestPrice: &first},
		{Models: []string{"gpt-5.4"}, BillingMode: BillingModePerRequest, PerRequestPrice: &second},
	}
	target = desktopTarget{platform: PlatformOpenAI, model: "public"}
	mapping := ChannelMappingResult{MappedModel: "public"}
	price, _ := p.price(t.Context(), "public", target, mapping, []*Account{&a})
	require.Equal(t, []desktopRate{{"request", "request", "0.1", ""}}, price.Rates)
	require.Contains(t, desktopPolicyModels("public", "public", &a), "gpt-5.4")
	other := desktopAccount(PlatformOpenAI, "public")
	price, _ = p.price(t.Context(), "public", target, mapping, []*Account{&a, &other})
	require.Equal(t, desktopPrice("variable"), price)
}

func TestDesktopCompositePoolRequiresOneProvenTarget(t *testing.T) {
	const id = "gpt-5.4"
	native := Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	deep := desktopAccount(PlatformDeepseek)
	deep.Credentials["model_mapping"] = map[string]any{id: "deepseek-chat"}
	require.Equal(t, CompositeClaimExplicit, CompositeAccountClaimStrength(&native, id))
	require.Equal(t, CompositeClaimExplicit, CompositeAccountClaimStrength(&deep, id))
	for _, claims := range [][]Account{{native, deep}, {deep, native}} {
		p := desktopPolicyFixture(nil, claims...)
		p.key.Group.Platform, p.scope.Platform = PlatformComposite, PlatformComposite
		p.key.Group.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{id}}
		result, err := p.gateway.DesktopCatalog(t.Context(), p.openAI, p.key, p.scope, "Group", false, nil, p.visibility, p.now)
		require.NoError(t, err)
		var reply desktopReply
		require.NoError(t, json.Unmarshal(result, &reply))
		require.Empty(t, reply.Data)
		source := &desktopModelSource{claims: claims}
		target := desktopTarget{platform: PlatformDeepseek, model: id}
		require.False(t, source.confirmsDesktopTarget(id, target))
		source.routes = []CompositeModelRoute{{
			Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: id,
			TargetPlatform: PlatformDeepseek, Endpoint: CompositeRouteEndpointChatCompletions,
		}}
		require.True(t, source.confirmsDesktopTarget(id, target))
	}
	weak := desktopAccount(PlatformOpenAI, "*")
	source := &desktopModelSource{claims: []Account{weak, deep}}
	require.True(t, source.confirmsDesktopTarget(id, desktopTarget{platform: PlatformDeepseek, model: id}))
}

type desktopChannelFailureRepo struct {
	ChannelRepository
	fail  string
	loads int
}

func (r *desktopChannelFailureRepo) ListAll(context.Context) ([]Channel, error) {
	r.loads++
	switch r.fail {
	case "list":
		return nil, errors.New("list unavailable")
	case "platforms":
		return []Channel{{ID: 1, GroupIDs: []int64{42}, Status: StatusActive}}, nil
	}
	return nil, nil
}

func (r *desktopChannelFailureRepo) GetGroupPlatforms(context.Context, []int64) (map[int64]string, error) {
	return nil, errors.New("platforms unavailable")
}

func TestDesktopChannelBackoffCannotPublishBasePrice(t *testing.T) {
	for _, fail := range []string{"list", "platforms"} {
		repo := &desktopChannelFailureRepo{fail: fail}
		channel := NewChannelService(repo, nil, nil, nil, nil)
		p := desktopPolicyFixture(channel, desktopAccount(PlatformOpenAI, "public"))
		unit := 0.25
		p.key.Group.ModelPricing = []ChannelModelPricing{{Models: []string{"public"}, BillingMode: BillingModePerRequest, PerRequestPrice: &unit}}
		read := func() ([]byte, error) {
			return p.gateway.DesktopCatalog(t.Context(), p.openAI, p.key, p.scope, "Group", false, nil, p.visibility, p.now)
		}
		body, err := read()
		require.Error(t, err)
		require.Empty(t, body)
		repo.fail = ""
		ordinary, err := channel.lookupGroupChannel(t.Context(), p.key.Group.ID)
		require.NoError(t, err)
		require.Nil(t, ordinary)
		body, err = read()
		require.ErrorIs(t, err, errDesktopCatalog)
		require.Empty(t, body)
		require.Equal(t, 1, repo.loads)
		channel.clearCache()
		for range 2 {
			body, err = read()
			require.NoError(t, err)
			var reply desktopReply
			require.NoError(t, json.Unmarshal(body, &reply))
			require.Len(t, reply.Data, 1)
			require.Equal(t, []desktopRate{{"request", "request", "0.25", ""}}, reply.Data[0].Pricing.Rates)
		}
		require.Equal(t, 2, repo.loads)
	}
}
