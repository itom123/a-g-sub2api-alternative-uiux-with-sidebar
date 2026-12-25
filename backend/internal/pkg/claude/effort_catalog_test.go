package claude

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEffortLevelsForModel(t *testing.T) {
	t.Parallel()

	tests := []struct {
		model string
		want  []string
	}{
		{model: "claude-opus-4-6", want: []string{"low", "medium", "high", "max"}},
		{model: "anthropic/claude-sonnet-4-6", want: []string{"low", "medium", "high", "max"}},
		{model: "claude-opus-5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "claude-opus-5-6", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "anthropic/claude-opus-5.6", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "global.anthropic.claude-opus-5-6", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "claude-sonnet-5-6", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "global.anthropic.claude-sonnet-5-6", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "anthropic/claude-opus-5.5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "claude-sonnet-5-5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "claude-haiku-5-5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "anthropic/claude-haiku-5.5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "us.anthropic.claude-haiku-5-5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "us.anthropic.claude-sonnet-5-5", want: []string{"low", "medium", "high", "xhigh", "max"}},
		{model: "claude-opus-4-5-20251101", want: []string{"low", "medium", "high"}},
		{model: "claude-haiku-4-5-20251001", want: nil},
		{model: "gpt-5.6", want: nil},
	}
	for _, tt := range tests {
		t.Run(tt.model, func(t *testing.T) {
			t.Parallel()
			require.Equal(t, tt.want, EffortLevelsForModel(tt.model))
		})
	}
}

func TestIsOpus55OpenRouterExactAlias(t *testing.T) {
	t.Parallel()
	for _, model := range []string{"claude-opus-5-5", "anthropic/claude-opus-5.5"} {
		require.True(t, IsOpus55(model), model)
	}
	for _, model := range []string{"claude-opus-5", "anthropic/claude-opus-5.6", "anthropic/claude-opus-5.5-preview"} {
		require.False(t, IsOpus55(model), model)
	}
}

func TestIsSonnet55(t *testing.T) {
	t.Parallel()
	for _, model := range []string{
		"claude-sonnet-5-5",
		"anthropic/claude-sonnet-5.5",
		"anthropic.claude-sonnet-5-5",
		"us.anthropic.claude-sonnet-5-5",
		"us-gov.anthropic.claude-sonnet-5-5",
		"global.anthropic.claude-sonnet-5-5-thinking",
	} {
		require.True(t, IsSonnet55(model), model)
	}
	for _, model := range []string{"claude-sonnet-5", "claude-sonnet-5-5-preview", "claude-opus-5-5"} {
		require.False(t, IsSonnet55(model), model)
	}
}

func TestIsSonnet5(t *testing.T) {
	for _, model := range []string{
		"claude-sonnet-5", "Claude-Sonnet-5-Thinking", "us.anthropic.claude-sonnet-5-v1",
		"global.anthropic.claude-sonnet-5-v1:0", "anthropic/claude-sonnet-5", "claude-sonnet-5@20991231",
		"claude-sonnet-5-20991231", "claude-sonnet-5-0", "claude-sonnet-5-low",
	} {
		require.True(t, IsSonnet5(model), model)
	}
	for _, model := range []string{
		"claude-sonnet-5-5", "claude-sonnet-5.5", "claude-sonnet-5-6-thinking", "claude-sonnet-5-5-20991231",
		"claude-sonnet-5-10", "claude-sonnet-50", "claude-sonnet-4-5", "claude-opus-5",
	} {
		require.False(t, IsSonnet5(model), model)
	}
}

func TestIsHaiku55(t *testing.T) {
	t.Parallel()
	for _, model := range []string{
		"claude-haiku-5-5",
		"anthropic/claude-haiku-5.5",
		"anthropic.claude-haiku-5-5",
		"us.anthropic.claude-haiku-5-5",
		"global.anthropic.claude-haiku-5-5-thinking",
	} {
		require.True(t, IsHaiku55(model), model)
	}
	for _, model := range []string{"claude-haiku-5", "claude-haiku-4-5", "claude-haiku-4-5-20251001", "claude-sonnet-5-5", "claude-opus-5-5"} {
		require.False(t, IsHaiku55(model), model)
	}
}

func TestClaude56ModelID(t *testing.T) {
	t.Parallel()
	for model, id := range map[string]string{
		"claude-opus-5-6":                    "claude-opus-5-6",
		"anthropic/claude-sonnet-5.6":        "claude-sonnet-5-6",
		"models/claude-opus-5-6-thinking":    "claude-opus-5-6",
		"claude-sonnet-5-6-20261221":         "claude-sonnet-5-6",
		"claude-opus-5-6@20261221":           "claude-opus-5-6",
		"global.anthropic.claude-opus-5-6":   "claude-opus-5-6",
		"global.anthropic.claude-sonnet-5-6": "claude-sonnet-5-6",
		"us.anthropic.claude-opus-5-6":       "claude-opus-5-6",
		"us-gov.anthropic.claude-sonnet-5-6": "claude-sonnet-5-6",
		"claude-opus-5-5":                    "",
		"claude-sonnet-5-6-preview":          "",
		"claude-opus-5-6@latest":             "",
		"claude-opus-5-60":                   "",
	} {
		require.Equal(t, id, Claude56ModelID(model), model)
	}
}

func TestPriceModelID(t *testing.T) {
	t.Parallel()
	for model, id := range map[string]string{
		"claude-opus-5-5":                    "claude-opus-5-5",
		"us.anthropic.claude-opus-5-6-v1":    "claude-opus-5-6",
		"anthropic/claude-sonnet-5.5":        "claude-sonnet-5-5",
		"Claude-Sonnet-5-6-XYZ":              "claude-sonnet-5-6",
		"claude-sonnet-5-5[1m]":              "claude-sonnet-5-5",
		"claude-haiku-5-5@latest":            "claude-haiku-5-5",
		"claude-fable-5-2-latest":            "claude-fable-5-2",
		"global.anthropic.claude-mythos-5-2": "claude-mythos-5-2",
		"claude-opus-5":                      "",
		"claude-opus-5-20991231":             "",
		"claude-opus-5-50":                   "",
		"claude-sonnet-4-5":                  "",
		"claude-fable-5-1":                   "",
		"claude-mythos-preview":              "",
		"claude-fable-5-2-preview":           "",
		"claude-haiku-5-6":                   "",
	} {
		require.Equal(t, id, PriceModelID(model), model)
	}
	// The request rules keep to the exact IDs.
	require.False(t, IsSonnet55("claude-sonnet-5-5-latest"))
	require.False(t, IsOpus55("us.anthropic.claude-opus-5-5-v1"))
	require.Empty(t, Claude56ModelID("claude-sonnet-5-6-xyz"))
}
