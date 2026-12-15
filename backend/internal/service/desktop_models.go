package service

import (
	"context"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/claude"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
)

// DesktopModels lists candidates only for schedulable accounts in the grant's
// group. Pinned upstream discovery is handled before this branch. A listing
// does not guarantee upstream availability for a later request.
func (s *GatewayService) DesktopModels(ctx context.Context, group *Group) ([]string, error) {
	source, err := s.desktopSource(ctx, group)
	if err != nil {
		return nil, err
	}
	return desktopChatModels(group, source.accounts, source.claims, source.routes), nil
}

type desktopModelSource struct {
	accounts, claims []Account
	routes           []CompositeModelRoute
}

func (s *GatewayService) desktopSource(ctx context.Context, group *Group) (*desktopModelSource, error) {
	if group == nil || group.ID <= 0 || !group.IsActive() {
		return nil, ErrGroupNotAllowed
	}
	accounts, err := s.accountRepo.ListSchedulableByGroupID(ctx, group.ID)
	if err != nil {
		return nil, err
	}
	var routes []CompositeModelRoute
	claims := accounts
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
	return &desktopModelSource{accounts: accounts, claims: claims, routes: routes}, nil
}

// An empty mapping for a native subscription means the gateway accepts the
// provider's models. Prefer its saved discovery snapshot. Without one, use
// the same provider defaults as /v1/models, never a global fallback for an
// arbitrary API-key endpoint. A configured mapping stays authoritative.
func desktopNativeModels(a *Account) []string {
	claudeAccount := a.IsAnthropicOAuthOrSetupToken()
	gptAccount := a.IsOpenAIOAuthLike()
	if !claudeAccount && !gptAccount {
		return nil
	}
	// Only an explicitly unfiltered OpenAI passthrough ignores stale mappings.
	// A wildcard can expand native IDs, but is never itself a selectable model.
	var mapping map[string]string
	if !a.IsOpenAIPassthroughEnabled() || a.IsOpenAIPassthroughModelFilterEnabled() {
		raw := a.Credentials["model_mapping"]
		mapping = stringMappingFromRaw(raw)
		switch m := raw.(type) {
		case nil, map[string]string:
		case map[string]any:
			if len(m) != len(mapping) {
				return nil
			}
		default:
			return nil
		}
		if len(mapping) > 0 {
			wildcard := false
			for key, target := range mapping {
				if strings.HasSuffix(key, "*") && strings.TrimSpace(target) != "" {
					wildcard = true
					break
				}
			}
			if !wildcard {
				return nil
			}
		}
	}
	var names []string
	if snapshot := a.GetUpstreamModelMetadataSnapshot(); snapshot != nil {
		for id, entry := range snapshot.Models {
			if entry.ID == "" || entry.ID == id {
				names = append(names, id)
			}
		}
	} else if claudeAccount {
		names = claude.DefaultModelIDs()
	} else {
		names = openai.DefaultModelIDs()
	}
	out := names[:0]
	for _, id := range names {
		isClaude := claudeAccount && strings.HasPrefix(id, "claude-")
		isGPT := gptAccount && strings.HasPrefix(id, "gpt-") && !strings.HasPrefix(id, "gpt-image-")
		if !isClaude && !isGPT {
			continue
		}
		if len(mapping) > 0 {
			if target, ok := resolveRequestedModelInMapping(mapping, id); !ok || strings.TrimSpace(target) == "" {
				continue
			}
		}
		if a.IsModelSupported(id) {
			out = append(out, id)
		}
	}
	return out
}

func desktopChatModels(group *Group, accounts, claims []Account, routes []CompositeModelRoute) []string {
	return desktopChatTargets(group, accounts, claims, routes, nil)
}

func desktopChatTargets(group *Group, accounts, claims []Account, routes []CompositeModelRoute, selected map[string]desktopTarget) []string {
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
		// Chat Completions is not a Claude Code client. Never offer a
		// different group's fallback as part of this device's consent.
		if group.ClaudeCodeOnly && a.Platform == PlatformAnthropic {
			continue
		}
		targets[a.Platform] = append(targets[a.Platform], a)
		names = append(names, desktopNativeModels(a)...)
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
			mapped := model
			if target, ok := resolveRequestedModelInMapping(stringMappingFromRaw(a.Credentials["model_mapping"]), model); ok {
				mapped = target
			}
			if isOpenAIImageGenerationModel(mapped) || isGeminiCompatibleImageModel(mapped) {
				continue
			}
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
				// Match the gateway's order. An ambiguous claim has a map
				// entry with an empty target and must never fall through.
				var claimed bool
				platform, claimed = owners[name]
				if !claimed {
					platform, _ = DetectModelPlatform(name)
				}
			}
		}
		if canServe(platform, model) {
			if selected != nil {
				selected[name] = desktopTarget{platform: platform, model: model}
			}
			result = append(result, name)
		}
	}
	return group.ModelAllowlist.FilterForListing(result)
}
