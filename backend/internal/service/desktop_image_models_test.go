package service

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestDesktopImageCatalogueRejectsPreMappingAliases(t *testing.T) {
	for _, platform := range []string{PlatformOpenAI, PlatformComposite} {
		t.Run(platform, func(t *testing.T) {
			group := &Group{ID: 31, Platform: platform, Status: StatusActive, AllowImageGeneration: true}
			account := desktopAccount(PlatformOpenAI)
			account.Credentials["model_mapping"] = map[string]any{
				"studio-picture": "gpt-image-2", "gpt-image-2": "gpt-image-2", "gpt-ag-fixture": "gpt-ag-fixture",
			}
			body := []byte(`{"model":"studio-picture","prompt":"synthetic fixture","n":1,"size":"1024x1024","response_format":"b64_json"}`)
			ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
			ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", bytes.NewReader(body))
			ctx.Request.Header.Set("Content-Type", "application/json")
			_, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(ctx, body)
			require.ErrorContains(t, err, "images endpoint requires an image model", "the real parser rejects this name before account mapping")
			images := desktopImageModels(group, []Account{account}, []Account{account}, nil)
			require.NotContains(t, images, "studio-picture", "never advertise a model this endpoint will reject before forwarding")
			require.Equal(t, []string{"gpt-image-2"}, images)
			require.Equal(t, []string{"gpt-ag-fixture"}, desktopChatModels(group, []Account{account}, []Account{account}, nil))
		})
	}
}

func TestDesktopImageCatalogueOAuthWithoutMapping(t *testing.T) {
	g := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true}
	a := Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth, Credentials: map[string]any{}}
	models := desktopImageModels(g, []Account{a}, []Account{a}, nil)
	require.Contains(t, models, "gpt-image-1")
	require.Contains(t, models, "gpt-image-2.6-flare")
	require.NotContains(t, models, "gpt-6-luna")
	a.Credentials["model_mapping"] = map[string]any{"pictures": "gpt-image-1"}
	require.Empty(t, desktopImageModels(g, []Account{a}, []Account{a}, nil), "account aliases are checked before mapping")
	require.Empty(t, desktopChatModels(g, []Account{a}, []Account{a}, nil), "an image alias must not leak into the chat-only catalogue of an old grant")
	a.Credentials["model_mapping"] = map[string]any{}
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "pictures", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-1", Endpoint: CompositeRouteEndpointImages}
	require.Contains(t, desktopImageModels(g, []Account{a}, []Account{a}, []CompositeModelRoute{route}), "pictures")
	a.Credentials["model_mapping"] = map[string]any{"disabled": ""}
	require.Empty(t, desktopImageModels(g, []Account{a}, []Account{a}, nil))
}
func TestDesktopImageCatalogueRoutesAliasesWildcardsAndACL(t *testing.T) {
	g := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true}
	a := desktopAccount(PlatformOpenAI, "gpt-image-1")
	a.Credentials["model_mapping"] = map[string]any{"picture-*": "gpt-image-1", "gpt-image-1": "gpt-image-1", "chat-only": "gpt-6-luna"}
	// A finite ACL cannot bypass the Images parser's model-name requirement.
	g.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"picture-team", "missing", "gpt-*"}}
	require.Equal(t, []string{"gpt-image-1"}, desktopImageModels(g, []Account{a}, []Account{a}, nil))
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
	a.Credentials["model_mapping"] = map[string]any{"gpt-image-2": "gpt-image-1"}
	limited := desktopAccount(PlatformGemini, "gpt-image-2")
	claims := []Account{a, limited}
	require.Empty(t, desktopImageModels(g, []Account{a}, claims, nil), "a temporarily unavailable provider still owns its configured alias")
	route := CompositeModelRoute{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "gpt-image-2", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-2", Endpoint: CompositeRouteEndpointImages}
	require.Equal(t, []string{"gpt-image-2"}, desktopImageModels(g, []Account{a}, claims, []CompositeModelRoute{route}))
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

func TestDesktopImageCatalogueRouteValidationWildcardsAndACL(t *testing.T) {
	group := &Group{ID: 31, Platform: PlatformComposite, Status: StatusActive, AllowImageGeneration: true,
		ModelAllowlist: GroupModelAllowlist{Enabled: true, Models: []string{"studio-picture", "studio-team", "gpt-image-2", "poster-studio", "prefix-team", "chained"}}}
	a := desktopAccount(PlatformOpenAI)
	a.Credentials["model_mapping"] = map[string]any{"studio-picture": "gpt-image-2", "studio-*": "gpt-image-2", "gpt-image-*": "gpt-image-2", "gpt-ag-fixture": "gpt-ag-fixture"}
	for _, endpoint := range []string{CompositeRouteEndpointImages, CompositeRouteEndpointAny} {
		t.Run(endpoint, func(t *testing.T) {
			routes := []CompositeModelRoute{
				{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "poster-studio", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-2", Endpoint: endpoint},
				{Enabled: true, MatchType: CompositeRouteMatchPrefix, PublicModel: "prefix-", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-2", Endpoint: endpoint},
				{Enabled: true, MatchType: CompositeRouteMatchExact, PublicModel: "chained", TargetPlatform: PlatformOpenAI, UpstreamModel: "studio-picture", Endpoint: endpoint},
			}
			images := desktopImageModels(group, []Account{a}, []Account{a}, routes)
			require.Equal(t, []string{"gpt-image-2", "poster-studio", "prefix-team"}, images)
			chat := desktopChatModels(group, []Account{a}, []Account{a}, routes)
			for _, id := range []string{"studio-picture", "studio-team", "gpt-image-2", "poster-studio", "prefix-team", "chained"} {
				require.NotContains(t, chat, id)
			}
			for _, route := range routes {
				body := []byte(`{"model":"` + route.PublicModel + `","prompt":"synthetic fixture"}`)
				ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
				ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", bytes.NewReader(body))
				ctx.Request.Header.Set("Content-Type", "application/json")
				ctx.Request = ctx.Request.WithContext(WithCompositeRouteDecision(ctx.Request.Context(), CompositeRouteDecision{
					Matched: true, TargetPlatform: PlatformOpenAI, PublicModel: route.PublicModel, UpstreamModel: route.UpstreamModel, Source: CompositeRouteSourceExplicit,
				}))
				_, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(ctx, body)
				if route.PublicModel == "chained" {
					require.Error(t, err)
				} else {
					require.NoError(t, err)
				}
			}
			restricted := *group
			restricted.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"studio-*", "poster-*"}}
			require.Equal(t, []string{"poster-studio"}, desktopImageModels(&restricted, []Account{a}, []Account{a}, routes))
		})
	}
}
