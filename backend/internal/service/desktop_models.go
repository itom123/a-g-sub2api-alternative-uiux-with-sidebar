package service

import (
	"context"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

// DesktopModels avoids the static compatibility fallbacks of public model
// listings. A name must have a concrete source in this group and a schedulable
// account. Pinned upstream discovery is handled before this branch.
func (s *GatewayService) DesktopModels(ctx context.Context, group *Group) ([]string, error) {
	if group == nil || group.ID <= 0 || !group.IsActive() {
		return nil, ErrGroupNotAllowed
	}
	accounts, err := s.accountRepo.ListSchedulableByGroupID(ctx, group.ID)
	if err != nil {
		return nil, err
	}
	var routes []CompositeModelRoute
	var claims []Account
	if group.Platform == PlatformComposite {
		// Match resolveCompositeModelOwnership: a temporarily limited provider
		// still claims its aliases. Load the configuration once for the catalog.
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
	return desktopChatModels(group, accounts, claims, routes), nil
}

func desktopChatModels(group *Group, accounts, claims []Account, routes []CompositeModelRoute) []string {
	composite := group.Platform == PlatformComposite
	targets := make(map[string][]*Account)
	owners := make(map[string]string)
	for _, account := range claims {
		for model, mapped := range stringMappingFromRaw(account.Credentials["model_mapping"]) {
			if strings.TrimSpace(mapped) == "" {
				continue
			}
			if p, ok := owners[model]; ok && p != account.Platform {
				owners[model] = "" // ambiguous, require an explicit route
			} else {
				owners[model] = account.Platform
			}
		}
	}
	var names []string
	for i := range accounts {
		a := &accounts[i]
		if !composite && a.Platform != group.Platform {
			continue
		}
		if !domain.UsesOpenAIGateway(a.Platform) && a.Platform != PlatformAnthropic {
			continue
		}
		targets[a.Platform] = append(targets[a.Platform], a)
		if a.IsOpenAIPassthroughEnabled() && !a.IsOpenAIPassthroughModelFilterEnabled() {
			continue
		}
		for model, mapped := range stringMappingFromRaw(a.Credentials["model_mapping"]) {
			if strings.TrimSpace(mapped) != "" {
				names = append(names, model)
			}
		}
	}
	if group.ModelAllowlistEnabled() {
		names = append(names, group.ModelAllowlist.Models...)
	}
	if composite {
		for _, r := range routes {
			endpoint := normalizeCompositeRouteEndpoint(r.Endpoint)
			if r.Enabled && r.MatchType == CompositeRouteMatchExact &&
				(endpoint == CompositeRouteEndpointAny || endpoint == CompositeRouteEndpointChatCompletions) {
				names = append(names, r.PublicModel)
			}
		}
	}
	canServe := func(platform, model string) bool {
		for _, a := range targets[platform] {
			if a.IsModelSupported(model) {
				return true
			}
		}
		return false
	}
	var result []string
	for _, name := range dedupeAndSortModelIDs(names) {
		if name == "" || strings.Contains(name, "*") {
			continue
		}
		platform, model := group.Platform, name
		if composite {
			if route, ok := matchCompositeRoute(routes, name, CompositeRouteEndpointChatCompletions); ok {
				platform = route.TargetPlatform
				if upstream := strings.TrimSpace(route.UpstreamModel); upstream != "" {
					model = upstream
				}
			} else {
				platform = owners[name]
			}
		}
		if canServe(platform, model) {
			result = append(result, name)
		}
	}
	return group.ModelAllowlist.FilterForListing(result)
}
