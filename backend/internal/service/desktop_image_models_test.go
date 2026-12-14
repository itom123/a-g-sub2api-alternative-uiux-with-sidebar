package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDesktopImageCatalogueOAuthWithoutMapping(t *testing.T) {
	g := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true}
	a := Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth, Credentials: map[string]any{}}
	models := desktopImageModels(g, []Account{a}, []Account{a}, nil)
	require.Contains(t, models, "gpt-image-1")
	require.Contains(t, models, "gpt-image-2.6-flare")
	require.NotContains(t, models, "gpt-6-luna")
	a.Credentials["model_mapping"] = map[string]any{"pictures": "gpt-image-1"}
	require.Equal(t, []string{"pictures"}, desktopImageModels(g, []Account{a}, []Account{a}, nil))
	require.Empty(t, desktopChatModels(g, []Account{a}, []Account{a}, nil), "an image alias must not leak into the chat-only catalogue of an old grant")
	a.Credentials["model_mapping"] = map[string]any{"disabled": ""}
	require.Empty(t, desktopImageModels(g, []Account{a}, []Account{a}, nil))
}
func TestDesktopImageCatalogueRoutesAliasesWildcardsAndACL(t *testing.T) {
	g := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true}
	a := desktopAccount(PlatformOpenAI, "gpt-image-1")
	a.Credentials["model_mapping"] = map[string]any{"picture-*": "gpt-image-1", "gpt-image-1": "gpt-image-1", "chat-only": "gpt-6-luna"}
	// An explicit finite ACL can expand an account's wildcard image alias.
	g.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"picture-team", "missing", "gpt-*"}}
	require.Equal(t, []string{"picture-team", "gpt-image-1"}, desktopImageModels(g, []Account{a}, []Account{a}, nil))
	g.ModelAllowlist = GroupModelAllowlist{}
	for _, endpoint := range []string{CompositeRouteEndpointImages, CompositeRouteEndpointAny} {
		route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "studio", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-1", Endpoint: endpoint}
		models := desktopImageModels(g, []Account{a}, []Account{a}, []CompositeModelRoute{route})
		require.Contains(t, models, "studio")
		require.NotContains(t, models, "chat-only")
		require.NotContains(t, models, "picture-*")
		route.Endpoint = CompositeRouteEndpointChatCompletions
		require.NotContains(t, desktopImageModels(g, []Account{a}, []Account{a}, []CompositeModelRoute{route}), "studio")
	}
	g.AllowImageGeneration = false
	require.Empty(t, desktopImageModels(g, []Account{a}, []Account{a}, nil))
}
func TestDesktopImageCatalogueNeverLeaksUnavailableOrAmbiguousModels(t *testing.T) {
	g := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true}
	a := desktopAccount(PlatformOpenAI, "gpt-image-1")
	a.Credentials["model_mapping"] = map[string]any{"shared": "gpt-image-1"}
	limited := desktopAccount(PlatformGemini, "shared")
	claims := []Account{a, limited}
	require.Empty(t, desktopImageModels(g, []Account{a}, claims, nil), "a temporarily unavailable provider still owns its configured alias")
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "shared", TargetPlatform: PlatformOpenAI, UpstreamModel: "shared", Endpoint: CompositeRouteEndpointImages}
	require.Equal(t, []string{"shared"}, desktopImageModels(g, []Account{a}, claims, []CompositeModelRoute{route}))
	require.Empty(t, desktopImageModels(g, nil, claims, []CompositeModelRoute{route}))
	nativeGemini := desktopAccount(PlatformGemini, "gemini-3-pro-image")
	require.Empty(t, desktopImageModels(g, []Account{nativeGemini}, []Account{nativeGemini}, nil))
	repo := &desktopCatalogRepo{schedulable: []Account{a}, configured: claims}
	svc := &GatewayService{accountRepo: repo}
	list, err := svc.DesktopImageModels(context.Background(), g)
	require.NoError(t, err)
	require.Empty(t, list)
	require.Equal(t, 1, repo.queries)
}
