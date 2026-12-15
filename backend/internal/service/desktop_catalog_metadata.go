package service

import (
	"reflect"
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

func desktopSavedHints(accounts []*Account, id string, snapshots map[*Account]*UpstreamModelMetadataSnapshot) desktopHints {
	var hints desktopHints
	for i, account := range accounts {
		snapshot, loaded := snapshots[account]
		if !loaded {
			snapshot = account.GetUpstreamModelMetadataSnapshot()
			snapshots[account] = snapshot
		}
		if snapshot == nil {
			return desktopHints{}
		}
		m, ok := snapshot.Models[id]
		if !ok || m.ID != "" && m.ID != id {
			return desktopHints{}
		}
		next := desktopHints{
			ID: id, DisplayName: m.DisplayName, Reasoning: m.Reasoning, Input: m.InputModalities,
			ContextWindow: m.ContextWindow, MaxContextWindow: m.MaxContextWindow, MaxOutputTokens: m.MaxOutputTokens,
			ReasoningEfforts: m.SupportedReasoningLevels, DefaultReasoningEffort: m.DefaultReasoningLevel,
		}
		if i > 0 && !reflect.DeepEqual(hints, next) {
			return desktopHints{}
		}
		hints = next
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

func (h desktopHints) project(group *Group, id string, target desktopTarget, managed bool) desktopRow {
	row := desktopRow{ID: id, Object: "model", OwnedBy: group.Platform}
	if managed {
		row.OwnedBy = "managed"
	}
	if spec, ok := domain.LookupPlatform(target.platform); ok && desktopPlatform.MatchString(spec.ID) && desktopLabel(spec.DisplayName) != "" {
		row.VendorID, row.VendorName = spec.ID, desktopLabel(spec.DisplayName)
	}
	if target.image {
		enabled := true
		row.SupportedEndpoints = []string{"/v1/images/generations"}
		row.SupportsImageGeneration, row.OutputModalities = &enabled, &[]string{"image"}
		return row
	}
	row.SupportedEndpoints = []string{"/v1/chat/completions"}
	row.DisplayName = desktopLabel(h.DisplayName)
	row.SupportsTools, row.SupportsStreaming, row.SupportsVision = h.Tools, h.Streaming, h.Vision
	if h.Images != nil && !*h.Images {
		row.SupportsImageGeneration = h.Images
	}
	row.InputModalities = desktopModalities(h.Input, "text", "image")
	row.OutputModalities = desktopModalities(h.Output, "text", "audio")
	row.ContextWindow, row.MaxContextWindow = desktopContextLimit(h.ContextWindow), desktopContextLimit(h.MaxContextWindow)
	row.MaxOutputTokens = desktopContextLimit(h.MaxOutputTokens)
	row.SupportsReasoning = h.Reasoning
	if h.Reasoning != nil && !*h.Reasoning {
		row.ReasoningEfforts = &[]string{}
		return row
	}
	if h.ReasoningEfforts != nil {
		levels := []string{}
		limit, bounded := reasoningEffortRank(group.MaxReasoningEffort)
		for _, level := range h.ReasoningEfforts {
			if level != "none" {
				level = NormalizeMaxReasoningEffort(level)
			}
			if level == "" || slices.Contains(levels, level) {
				continue
			}
			mapped, _ := mapReasoningEffort(level, group.ReasoningEffortMappings, id)
			rank, known := reasoningEffortRank(level)
			// Never advertise a choice that will be denied or rewritten.
			if mapped != level || known && bounded && rank > limit {
				continue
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
