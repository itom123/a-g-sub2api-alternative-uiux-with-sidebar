package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type desktopCatalogRepo struct {
	AccountRepository
	schedulable []Account
	configured  []Account
	queries     int
}

func (r *desktopCatalogRepo) ListSchedulableByGroupID(context.Context, int64) ([]Account, error) {
	return r.schedulable, nil
}

func (r *desktopCatalogRepo) ListModelAvailabilityCandidates(context.Context, *int64, []string, bool) ([]Account, error) {
	r.queries++
	return r.configured, nil
}

func TestDesktopCompositeOwnershipSurvivesTransientLimits(t *testing.T) {
	group := &Group{ID: 1, Platform: PlatformComposite, Status: StatusActive}
	available := desktopAccount(PlatformOpenAI, "direct", "shared", "cross-protocol")
	repo := &desktopCatalogRepo{
		schedulable: []Account{available},
		configured: []Account{available, desktopAccount(PlatformDeepseek, "shared", "limited"),
			desktopAccount(PlatformGemini, "cross-protocol")},
	}
	svc := &GatewayService{accountRepo: repo}
	names, err := svc.DesktopModels(t.Context(), group)
	require.NoError(t, err)
	require.Equal(t, []string{"direct"}, names)
	require.Equal(t, 1, repo.queries)

	// An explicit chat route may resolve a cross-provider alias.
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "shared",
		TargetPlatform: PlatformOpenAI, UpstreamModel: "direct", Endpoint: CompositeRouteEndpointChatCompletions}
	require.Equal(t, []string{"direct", "shared"}, desktopChatModels(group, repo.schedulable, repo.configured, []CompositeModelRoute{route}))
	group.Platform = PlatformOpenAI
	names, err = svc.DesktopModels(t.Context(), group)
	require.NoError(t, err)
	require.Equal(t, []string{"cross-protocol", "direct", "shared"}, names)
	require.Equal(t, 1, repo.queries, "non-composite groups have no extra ownership lookup")
}

func desktopAccount(platform string, models ...string) Account {
	m := make(map[string]any)
	for _, name := range models {
		m[name] = name
	}
	return Account{Platform: platform, Type: AccountTypeAPIKey, Credentials: map[string]any{"model_mapping": m}}
}

func TestDesktopModelsRequireSource(t *testing.T) {
	g := &Group{ID: 1, Platform: PlatformOpenAI}
	allowed := desktopAccount(PlatformOpenAI, "draft-v1", "draft-v2", "draft-v2", "never-alias-*")
	wrong := desktopAccount(PlatformAnthropic, "other")
	unmapped := desktopAccount(PlatformOpenAI)
	require.Empty(t, desktopChatModels(g, nil, nil, nil))
	require.Empty(t, desktopChatModels(g, []Account{wrong, unmapped}, nil, nil))
	require.Equal(t, []string{"draft-v1", "draft-v2"}, desktopChatModels(g, []Account{allowed, wrong, unmapped}, nil, nil))
	g.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"draft-v2", "missing", "never-alias-real"}}
	require.Equal(t, []string{"draft-v2", "never-alias-real"}, desktopChatModels(g, []Account{allowed}, nil, nil))
	require.Empty(t, desktopChatModels(g, []Account{wrong}, nil, nil))
	g.ModelAllowlist.Models = []string{"draft-*"}
	require.Equal(t, []string{"draft-v1", "draft-v2"}, desktopChatModels(g, []Account{allowed}, nil, nil))
}

func TestDesktopModelsCompositeChatOnly(t *testing.T) {
	g := &Group{ID: 1, Platform: PlatformComposite}
	openai := desktopAccount(PlatformOpenAI, "both", "direct")
	anthropic := desktopAccount(PlatformAnthropic, "both")
	accounts := []Account{openai, anthropic}
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "alias",
		TargetPlatform: PlatformOpenAI, UpstreamModel: "direct", Endpoint: CompositeRouteEndpointChatCompletions}
	require.Equal(t, []string{"direct"}, desktopChatModels(g, accounts, accounts, nil))
	require.Equal(t, []string{"alias", "direct"}, desktopChatModels(g, accounts, accounts, []CompositeModelRoute{route}))
	route.Endpoint = CompositeRouteEndpointImages
	require.Equal(t, []string{"direct"}, desktopChatModels(g, accounts, accounts, []CompositeModelRoute{route}))
	route.Endpoint = CompositeRouteEndpointAny
	route.UpstreamModel = "missing"
	require.Equal(t, []string{"direct"}, desktopChatModels(g, accounts, accounts, []CompositeModelRoute{route}))
	route.TargetPlatform = PlatformGemini
	route.UpstreamModel = "direct"
	require.Equal(t, []string{"direct"}, desktopChatModels(g, accounts, accounts, []CompositeModelRoute{route}))
}

func TestDesktopNativeSubscriptionModels(t *testing.T) {
	for _, typ := range []string{AccountTypeOAuth, AccountTypeSetupToken} {
		for _, provider := range []struct {
			platform, expected, forbidden string
		}{
			{PlatformAnthropic, "claude-sonnet-4-6", "gpt-6-luna"},
			{PlatformOpenAI, "gpt-6-luna", "claude-sonnet-4-6"},
		} {
			t.Run(provider.platform+"/"+typ, func(t *testing.T) {
				g := &Group{ID: 1, IsExclusive: true, Platform: provider.platform, Status: StatusActive}
				a := Account{Type: typ, Platform: provider.platform, Credentials: map[string]any{}}
				repo := &desktopCatalogRepo{schedulable: []Account{a}}
				svc := &GatewayService{accountRepo: repo}
				list, err := svc.DesktopModels(t.Context(), g)
				require.NoError(t, err)
				require.Contains(t, list, provider.expected)
				require.NotContains(t, list, provider.forbidden)
				require.NotContains(t, list, "gpt-5.5")
				require.NotContains(t, list, "gpt-image-2.6-flare")
				require.Empty(t, desktopChatModels(g, nil, nil, nil))
				a.Credentials["model_mapping"] = map[string]any{"selected": provider.expected}
				require.Equal(t, []string{"selected"}, desktopChatModels(g, []Account{a}, nil, nil))
				a.Credentials["model_mapping"] = map[string]any{"disabled": ""}
				require.Empty(t, desktopChatModels(g, []Account{a}, nil, nil))
				a.Credentials["model_mapping"] = map[string]any{}
				g.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{provider.expected}}
				require.Equal(t, []string{provider.expected}, desktopChatModels(g, []Account{a}, nil, nil))
				g.ModelAllowlist = GroupModelAllowlist{}
				a.Extra = map[string]any{UpstreamModelMetadataExtraKey: UpstreamModelMetadataSnapshot{
					Models: map[string]UpstreamModelMetadata{
						provider.expected: {ID: provider.expected}, provider.forbidden: {ID: provider.forbidden},
						"internal": {ID: "internal"}, "gpt-image-2": {ID: "gpt-image-2"},
						"gpt-5.5": {ID: "gpt-5.5"}, "claude-mismatch": {ID: "other"},
					},
				}}
				require.Equal(t, []string{provider.expected}, desktopChatModels(g, []Account{a}, nil, nil))
				if provider.platform == PlatformAnthropic {
					g.ClaudeCodeOnly = true
					fallback := int64(2)
					g.FallbackGroupID = &fallback
					require.Empty(t, desktopChatModels(g, []Account{a}, nil, nil))
				}
			})
		}
	}
}

func TestDesktopCompositeNativeOwnership(t *testing.T) {
	g := &Group{ID: 1, Platform: PlatformComposite, Status: StatusActive}
	claude := Account{Platform: PlatformAnthropic, Type: AccountTypeOAuth}
	gpt := Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	unmapped := []Account{claude, gpt}
	names := desktopChatModels(g, unmapped, unmapped, nil)
	require.Contains(t, names, "claude-sonnet-4-6")
	require.Contains(t, names, "gpt-6-luna")
	// A temporarily disabled explicit owner beats the detector. An ambiguous
	// claim cannot be resolved by guessing from the name.
	claims := []Account{desktopAccount(PlatformDeepseek, "claude-sonnet-4-6", "gpt-6-luna"), desktopAccount(PlatformOpenAI, "gpt-6-luna")}
	names = desktopChatModels(g, unmapped, claims, nil)
	require.NotContains(t, names, "claude-sonnet-4-6")
	require.NotContains(t, names, "gpt-6-luna")
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "gpt-6-luna",
		Endpoint: CompositeRouteEndpointChatCompletions, TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-6-luna"}
	g.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"gpt-6-luna", "claude-sonnet-4-6"}}
	require.Equal(t, []string{"gpt-6-luna"}, desktopChatModels(g, unmapped, claims, []CompositeModelRoute{route}))
	require.Empty(t, desktopChatModels(g, []Account{claude}, claims, []CompositeModelRoute{route}))
}

func TestDesktopNativeMappingPolicy(t *testing.T) {
	for _, tc := range []struct{ platform, allowed, second, pattern string }{
		{PlatformAnthropic, "claude-sonnet-4-6", "claude-opus-4-6", "claude-sonnet-*"},
		{PlatformOpenAI, "gpt-6-luna", "gpt-6-other", "gpt-6-l*"},
	} {
		t.Run(tc.platform, func(t *testing.T) {
			g := &Group{ID: 1, Platform: tc.platform}
			m := map[string]any{tc.pattern: tc.allowed}
			a := Account{Platform: tc.platform, Type: AccountTypeOAuth,
				Credentials: map[string]any{"model_mapping": m},
				Extra: map[string]any{UpstreamModelMetadataExtraKey: UpstreamModelMetadataSnapshot{
					Models: map[string]UpstreamModelMetadata{tc.allowed: {ID: tc.allowed}, tc.second: {ID: tc.second}},
				}}}
			list := func() []string { return desktopChatModels(g, []Account{a}, nil, nil) }
			require.Equal(t, []string{tc.allowed}, list())
			m[tc.allowed] = ""
			require.Empty(t, list(), "exact denial beats wildcard")
			delete(m, tc.allowed)
			m[tc.pattern] = false
			require.Empty(t, list(), "malformed mappings cannot open the native list")
			delete(m, tc.pattern)
			m["legacy"] = tc.allowed
			if tc.platform == PlatformOpenAI {
				a.Extra["openai_passthrough"] = true
				require.Contains(t, list(), tc.allowed)
				require.NotContains(t, list(), "legacy")
				a.Extra["openai_passthrough_model_filter"] = true
				require.NotContains(t, list(), tc.allowed)
			}
		})
	}
}
