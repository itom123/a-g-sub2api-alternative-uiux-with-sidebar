package service

import (
	"context"
	"slices"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

// Only public, typed hints are eligible. In particular no account mappings,
// provider prices, tool definitions or raw capability objects cross this join.
type desktopHints struct {
	ID                     string   `json:"id"`
	DisplayName            string   `json:"display_name"`
	Tools                  *bool    `json:"supports_tools"`
	Streaming              *bool    `json:"supports_streaming"`
	Vision                 *bool    `json:"supports_vision"`
	Images                 *bool    `json:"supports_image_generation"`
	Reasoning              *bool    `json:"supports_reasoning"`
	Input                  []string `json:"input_modalities"`
	Output                 []string `json:"output_modalities"`
	ContextWindow          int64    `json:"context_window"`
	MaxContextWindow       int64    `json:"max_context_window"`
	MaxOutputTokens        int64    `json:"max_output_tokens"`
	ReasoningEfforts       []string `json:"reasoning_efforts"`
	DefaultReasoningEffort string   `json:"default_reasoning_effort"`
}

// Intersect each field separately. An unknown field cannot cancel an
// explicit denial, including an empty list. Never pick an account by order.
func intersectDesktopHints(a, b desktopHints) desktopHints {
	if a.ID == "" {
		return b
	}
	if b.ID == "" {
		return a
	}
	flag := func(x, y *bool) *bool {
		if x == nil || y != nil && !*y {
			return y
		}
		return x
	}
	common := func(x, y []string) []string {
		if x == nil {
			return y
		}
		if y == nil {
			return x
		}
		out := []string{}
		for _, v := range x {
			if slices.Contains(y, v) && !slices.Contains(out, v) {
				out = append(out, v)
			}
		}
		slices.Sort(out)
		return out
	}
	limit := func(x, y int64) int64 {
		x, y = desktopContextLimit(x), desktopContextLimit(y)
		if x == 0 {
			return y
		}
		if y == 0 {
			return x
		}
		return min(x, y)
	}
	if a.DisplayName != b.DisplayName {
		a.DisplayName = ""
	}
	if a.DefaultReasoningEffort != b.DefaultReasoningEffort {
		a.DefaultReasoningEffort = ""
	}
	a.Tools, a.Streaming = flag(a.Tools, b.Tools), flag(a.Streaming, b.Streaming)
	a.Vision, a.Images = flag(a.Vision, b.Vision), flag(a.Images, b.Images)
	a.Reasoning = flag(a.Reasoning, b.Reasoning)
	a.Input, a.Output = common(a.Input, b.Input), common(a.Output, b.Output)
	a.ReasoningEfforts = common(a.ReasoningEfforts, b.ReasoningEfforts)
	a.ContextWindow = limit(a.ContextWindow, b.ContextWindow)
	a.MaxContextWindow = limit(a.MaxContextWindow, b.MaxContextWindow)
	a.MaxOutputTokens = limit(a.MaxOutputTokens, b.MaxOutputTokens)
	return a
}

// A public pin may restrict a channel target even when the target's own
// row was filtered out. It cannot supply positive capabilities on its own.
func restrictMappedDesktopHints(target, public desktopHints) desktopHints {
	if public.ID == "" {
		return target
	}
	if target.ID == "" {
		target.ID = public.ID
	}
	denial := func(flag *bool) *bool {
		if flag != nil && !*flag {
			return flag
		}
		return nil
	}
	public.Tools, public.Streaming = denial(public.Tools), denial(public.Streaming)
	public.Vision, public.Images = denial(public.Vision), denial(public.Images)
	public.Reasoning = denial(public.Reasoning)
	if target.Input == nil && public.Input != nil {
		target.Input = []string{}
	}
	if target.Output == nil && public.Output != nil {
		target.Output = []string{}
	}
	if target.ReasoningEfforts == nil && public.ReasoningEfforts != nil {
		target.ReasoningEfforts = []string{}
	}
	if desktopContextLimit(target.ContextWindow) == 0 && desktopContextLimit(target.MaxContextWindow) == 0 {
		public.ContextWindow, public.MaxContextWindow = 0, 0
	}
	if desktopContextLimit(target.MaxOutputTokens) == 0 {
		public.MaxOutputTokens = 0
	}
	return intersectDesktopHints(target, public)
}

func desktopSavedHints(accounts []*Account, id string, snapshots map[*Account]*UpstreamModelMetadataSnapshot, request string) desktopHints {
	var hints desktopHints
	for _, account := range accounts {
		snapshot, loaded := snapshots[account]
		if !loaded {
			snapshot = account.GetUpstreamModelMetadataSnapshot()
			snapshots[account] = snapshot
		}
		if snapshot == nil {
			continue
		}
		for _, name := range desktopPolicyModels(id, request, account) {
			m, ok := snapshot.Models[name]
			if !ok || m.ID != "" && m.ID != name {
				continue
			}
			next := desktopHints{
				ID: id, Reasoning: m.Reasoning, Input: m.InputModalities,
				ContextWindow: m.ContextWindow, MaxContextWindow: m.MaxContextWindow, MaxOutputTokens: m.MaxOutputTokens,
				ReasoningEfforts: m.SupportedReasoningLevels, DefaultReasoningEffort: m.DefaultReasoningLevel,
			}
			if name == id {
				next.DisplayName = m.DisplayName
			}
			hints = intersectDesktopHints(hints, next)
		}
	}
	return hints
}

func desktopContextLimit(value int64) int64 {
	if value > 0 && value <= 100_000_000 {
		return value
	}
	return 0
}

func desktopModalities(values []string, allowed ...string) *[]string {
	if values == nil {
		return nil
	}
	result := []string{}
	for _, value := range values {
		if slices.Contains(allowed, value) && !slices.Contains(result, value) {
			result = append(result, value)
		}
	}
	return &result
}

func desktopPolicyModels(id, request string, a *Account) []string {
	names := []string{id}
	if request != "" && request != id {
		names = append(names, request)
	}
	concrete, upstream := desktopForwardModels(a, request, false)
	if concrete != "" && !slices.Contains(names, concrete) {
		names = append(names, concrete)
	}
	if upstream != "" && !slices.Contains(names, upstream) {
		names = append(names, upstream)
	}
	return names
}

func (h desktopHints) project(ctx context.Context, group *Group, id string, target desktopTarget, accounts []*Account, managed bool) desktopRow {
	row := desktopRow{ID: id, Object: "model", OwnedBy: group.Platform}
	if managed {
		row.OwnedBy = "managed"
	}
	if spec, ok := domain.LookupPlatform(target.platform); ok && desktopPlatform.MatchString(spec.ID) && desktopCatalogLabel(spec.DisplayName) != "" {
		row.VendorID, row.VendorName = spec.ID, desktopCatalogLabel(spec.DisplayName)
	}
	if target.image {
		enabled := true
		row.SupportedEndpoints = []string{"/v1/images/generations"}
		row.SupportsImageGeneration, row.OutputModalities = &enabled, &[]string{"image"}
		return row
	}
	row.SupportedEndpoints = []string{"/v1/chat/completions"}
	row.DisplayName = desktopCatalogLabel(h.DisplayName)
	row.SupportsTools, row.SupportsStreaming, row.SupportsVision = h.Tools, h.Streaming, h.Vision
	if h.Images != nil && !*h.Images {
		row.SupportsImageGeneration = h.Images
	}
	row.InputModalities = desktopModalities(h.Input, "text", "image")
	if row.InputModalities != nil && !slices.Contains(*row.InputModalities, "image") {
		no := false
		row.SupportsVision = &no
	}
	row.OutputModalities = desktopModalities(h.Output, "text", "audio")
	row.ContextWindow, row.MaxContextWindow = desktopContextLimit(h.ContextWindow), desktopContextLimit(h.MaxContextWindow)
	if row.ContextWindow > 0 && row.MaxContextWindow > 0 {
		limit := min(row.ContextWindow, row.MaxContextWindow)
		row.ContextWindow, row.MaxContextWindow = limit, limit
	}
	row.MaxOutputTokens = desktopContextLimit(h.MaxOutputTokens)
	row.SupportsReasoning = h.Reasoning
	if h.Reasoning != nil && !*h.Reasoning {
		row.ReasoningEfforts = &[]string{}
		return row
	}
	mappings := InheritGlobalReasoningEffortMappings(ctx, group.ReasoningEffortMappings)
	models := []string{id}
	if target.model != id {
		models = append(models, target.model)
	}
	for _, account := range accounts {
		for _, model := range desktopPolicyModels(id, target.model, account) {
			if !slices.Contains(models, model) {
				models = append(models, model)
			}
		}
	}
	if h.ReasoningEfforts == nil && (len(mappings) != 0 || group.MaxReasoningEffort != "") {
		// Bound ID-only client fallback using the gateway's existing reference
		// levels. An unknown reference under policy must not revive a denial.
		for _, model := range models {
			var reference []configuredCodexReasoningLevel
			switch {
			case target.platform == PlatformOpenAI && isOpenAICodexReasoningGPTModel(model):
				reference = configuredCodexGPTReasoningLevels(model)
			case target.platform == PlatformAnthropic:
				reference = configuredCodexClaudeReasoningLevels(model)
			}
			if len(reference) == 0 {
				continue
			}
			options := make([]string, 0, len(reference))
			for _, option := range reference {
				if h.ReasoningEfforts == nil || slices.Contains(h.ReasoningEfforts, option.Effort) {
					options = append(options, option.Effort)
				}
			}
			h.ReasoningEfforts = options
		}
		if h.ReasoningEfforts == nil {
			h.ReasoningEfforts = []string{}
		}
	}
	if h.ReasoningEfforts != nil {
		levels := []string{}
		limit, bounded := reasoningEffortRank(group.MaxReasoningEffort)
		if target.platform == PlatformAnthropic && NormalizeMaxReasoningEffort(group.MaxReasoningEffort) == "minimal" {
			limit, _ = reasoningEffortRank("low")
		}
	nextLevel:
		for _, level := range h.ReasoningEfforts {
			if level != "none" {
				level = NormalizeMaxReasoningEffort(level)
			}
			if level == "" || slices.Contains(levels, level) {
				continue
			}
			rank, known := reasoningEffortRank(level)
			// Never advertise a choice that will be denied or rewritten.
			if known && bounded && rank > limit {
				continue
			}
			for _, model := range models {
				mapped, _ := mapReasoningEffort(level, mappings, model)
				if target.platform == PlatformAnthropic && mapped == "minimal" {
					mapped = "low"
				}
				if mapped != level {
					continue nextLevel
				}
			}
			levels = append(levels, level)
			if level == h.DefaultReasoningEffort {
				row.DefaultReasoningEffort = level
			}
		}
		row.ReasoningEfforts = &levels
	}
	return row
}
