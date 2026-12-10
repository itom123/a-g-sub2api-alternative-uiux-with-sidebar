package service

import (
	"sort"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

// ListReferenceModelNamesForPlatform combines the current price catalog with
// the same built-in model IDs used by model discovery. These are reference
// names, not an account's supported models or a change to its allowlist.
func (s *PricingService) ListReferenceModelNamesForPlatform(platform domain.PlatformSpec) []string {
	names := make([]string, 0)
	if s != nil && platform.LiteLLMProvider != "" {
		names = append(names, s.ListModelNamesForPlatform(platform)...)
	}
	// Do not use defaultModelsListCandidateIDs for arbitrary platforms: its
	// historical default is the Claude list, including for CN providers.
	switch platform.ID {
	case PlatformAnthropic, PlatformOpenAI, PlatformGemini, PlatformAntigravity,
		PlatformGrok, PlatformOpenCodeGo, PlatformTypeSafe:
		names = append(names, defaultModelsListCandidateIDs(platform.ID)...)
	}
	seen := make(map[string]struct{}, len(names))
	result := make([]string, 0, len(names))
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" || name == "__other__" || strings.Contains(name, "*") {
			continue
		}
		key := strings.ToLower(name)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, name)
	}
	sort.Strings(result)
	return result
}
