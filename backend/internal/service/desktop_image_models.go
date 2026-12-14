package service

import (
	"context"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
)

// DesktopImageModels is an endpoint-specific configured-capability catalogue.
// It never performs paid discovery and makes no live-availability claim.
func (s *GatewayService) DesktopImageModels(ctx context.Context, group *Group) ([]string, error) {
	if group == nil || !group.IsActive() {
		return nil, ErrGroupNotAllowed
	}
	if !group.AllowImageGeneration {
		return []string{}, nil
	}
	accounts, err := s.accountRepo.ListSchedulableByGroupID(ctx, group.ID)
	if err != nil {
		return nil, err
	}
	var routes []CompositeModelRoute
	claims := accounts
	if group.Platform == PlatformComposite {
		claims, err = s.accountRepo.ListModelAvailabilityCandidates(ctx, &group.ID, domain.ConcretePlatformIDs(), false)
		if err != nil {
			return nil, err
		}
		if s.compositeResolver != nil && s.compositeResolver.repo != nil {
			routes, err = s.compositeResolver.repo.ListByGroup(ctx, group.ID, false)
			if err != nil {
				return nil, err
			}
		}
	}
	return desktopImageModels(group, accounts, claims, routes), nil
}

func desktopImageModels(group *Group, accounts, claims []Account, routes []CompositeModelRoute) []string {
	if group == nil || !group.AllowImageGeneration {
		return []string{}
	}
	names := []string{}
	for i := range accounts {
		a := &accounts[i]
		if group.Platform != PlatformComposite && a.Platform != group.Platform {
			continue
		}
		for id, target := range stringMappingFromRaw(a.Credentials["model_mapping"]) {
			if target == "" {
				continue
			}
			if isOpenAIImageGenerationModel(target) || isGeminiCompatibleImageModel(target) {
				names = append(names, id)
			}
		}
		if a.IsOpenAIOAuthLike() {
			ids := openai.DefaultModelIDs()
			if snapshot := a.GetUpstreamModelMetadataSnapshot(); snapshot != nil {
				for id := range snapshot.Models {
					ids = append(ids, id)
				}
			}
			for _, id := range ids {
				if IsGPTImageGenerationModel(id) && a.IsModelSupported(id) {
					names = append(names, id)
				}
			}
		}
	}
	if group.ModelAllowlistEnabled() {
		names = append(names, group.ModelAllowlist.Models...)
	}
	for _, r := range routes {
		endpoint := normalizeCompositeRouteEndpoint(r.Endpoint)
		if r.Enabled && r.MatchType == CompositeRouteMatchExact && (endpoint == CompositeRouteEndpointImages || endpoint == CompositeRouteEndpointAny) &&
			(endpoint == CompositeRouteEndpointImages || isOpenAIImageGenerationModel(r.PublicModel) || isOpenAIImageGenerationModel(r.UpstreamModel) || isGeminiCompatibleImageModel(r.UpstreamModel)) {
			names = append(names, r.PublicModel)
		}
	}
	out := []string{}
	for _, public := range dedupeAndSortModelIDs(names) {
		if public == "" || strings.Contains(public, "*") {
			continue
		}
		platform, model := group.Platform, public
		if group.Platform == PlatformComposite {
			if r, ok := matchCompositeRoute(routes, public, CompositeRouteEndpointImages); ok {
				platform = r.TargetPlatform
				if r.UpstreamModel != "" {
					model = r.UpstreamModel
				}
			} else if p, claimed := desktopImageOwner(claims, public); claimed {
				platform = p
			} else {
				platform, _ = DetectModelPlatform(public)
			}
		}
		// Native Gemini is a different protocol, not this desktop Images API.
		if platform != PlatformOpenAI && platform != PlatformGrok {
			continue
		}
		// Images validates this name before account model_mapping applies.
		// Only a Composite route can supply a different name before parsing.
		if platform == PlatformOpenAI && validateCompatibleImagesModel(model) != nil {
			continue
		}
		for i := range accounts {
			a := &accounts[i]
			if a.Platform != platform || !a.IsModelSupported(model) {
				continue
			}
			mapped := model
			if target, ok := resolveRequestedModelInMapping(stringMappingFromRaw(a.Credentials["model_mapping"]), model); ok {
				mapped = target
			}
			if isGeminiCompatibleImageModel(mapped) {
				if a.Type != AccountTypeAPIKey || platform != PlatformOpenAI {
					continue
				}
			} else if !isOpenAIImageGenerationModel(mapped) {
				continue
			}
			if platform == PlatformOpenAI && !a.SupportsOpenAIImageCapability(OpenAIImagesCapabilityNative) {
				continue
			}
			out = append(out, public)
			break
		}
	}
	return group.ModelAllowlist.FilterForListing(out)
}

func desktopImageOwner(claims []Account, model string) (string, bool) {
	platform, claimed := "", false
	for i := range claims {
		a := &claims[i]
		if target, ok := resolveRequestedModelInMapping(stringMappingFromRaw(a.Credentials["model_mapping"]), model); ok && strings.TrimSpace(target) != "" {
			if claimed && platform != a.Platform {
				return "", true
			}
			platform, claimed = a.Platform, true
		}
	}
	return platform, claimed
}
