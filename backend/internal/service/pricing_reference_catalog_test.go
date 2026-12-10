package service

import (
	"sort"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/stretchr/testify/require"
)

func TestReferenceModelNamesIncludeDefaultAliasesWithoutChangingCatalog(t *testing.T) {
	svc := newStubPricingServiceFromJSON(t, `{
		"reference-only-model": {"litellm_provider":"openai","input_cost_per_token":0.000003,"output_cost_per_token":0.000004},
		"gpt-6.2-sol": {"litellm_provider":"openai","input_cost_per_token":0.000003,"output_cost_per_token":0.000004},
		"hidden-wildcard*": {"litellm_provider":"openai","input_cost_per_token":0.000003,"output_cost_per_token":0.000004}
	}`)
	spec, ok := domain.LookupPlatform(domain.PlatformOpenAI)
	require.True(t, ok)
	before := svc.ListModelNamesForPlatform(spec)
	got := svc.ListReferenceModelNamesForPlatform(spec)
	require.Contains(t, got, "reference-only-model")
	require.NotContains(t, got, "hidden-wildcard*")
	require.Subset(t, got, openai.DefaultModelIDs())
	require.True(t, sort.StringsAreSorted(got))
	seen := make(map[string]bool)
	for _, model := range got {
		require.False(t, seen[model], "duplicate model %q", model)
		seen[model] = true
	}
	require.Equal(t, before, svc.ListModelNamesForPlatform(spec), "reading references must not add catalog/allowlist entries")
}

func TestReferenceModelNamesDoNotGiveCNProvidersClaudeDefaults(t *testing.T) {
	var svc *PricingService
	for _, platform := range []string{domain.PlatformDeepseek, domain.PlatformKimi, domain.PlatformCommandCode} {
		spec, ok := domain.LookupPlatform(platform)
		require.True(t, ok)
		require.Empty(t, svc.ListReferenceModelNamesForPlatform(spec), platform)
	}
}
