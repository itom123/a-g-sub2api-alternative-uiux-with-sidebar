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
