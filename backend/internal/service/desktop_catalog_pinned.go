package service

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"
)

// Only a verified desktop listing waits for a fresh parent. Each concurrent
// account read owns its deadline until the existing pinned fanout completes.
type desktopModelsReadKey struct{}

func (s *OpenAIGatewayService) FetchPinnedDesktopModels(ctx context.Context, group *Group, switches int, scope *DesktopCatalogScope) (*OpenAIModelsResponse, *Account, error) {
	if scope == nil || group == nil || scope.GroupID != group.ID || scope.Platform != PlatformOpenAI {
		return nil, nil, errDesktopCatalog
	}
	return s.fetchPinnedModelList(ctx, group, switches, "", scope)
}

func mergeDesktopPinned(group *Group, results []pinnedOpenAIModelsResult, scope *DesktopCatalogScope) (*OpenAIModelsResponse, *Account, error) {
	if len(results) == 0 {
		return nil, nil, errDesktopCatalog
	}
	bodies := make([][]byte, 0, len(results))
	for _, result := range results {
		if result.response == nil || !time.Now().Before(result.response.desktopUntil) {
			return nil, nil, errDesktopCatalog
		}
		scope.LimitExpiry(&result.response.desktopUntil)
		bodies = append(bodies, result.response.Body)
	}
	body, err := desktopPinnedRows(group, bodies, false)
	if err != nil {
		return nil, nil, err
	}
	return &OpenAIModelsResponse{Body: body}, results[0].account, nil
}

// Operate on the eligible accounts' public aliases before first-wins
// deduplication. A media-only declaration never becomes a chat route.
func desktopPinnedRows(group *Group, bodies [][]byte, manifest bool) ([]byte, error) {
	field, idField := "data", "id"
	if manifest {
		field, idField = "models", "slug"
	}
	var order []string
	byID := make(map[string]desktopHints)
	blocked := make(map[string]bool)
	for _, body := range bodies {
		_, entries, err := modelCatalogEntries(body, field)
		if err != nil {
			return nil, err
		}
		for _, raw := range entries {
			var fields map[string]json.RawMessage
			if json.Unmarshal(raw, &fields) != nil {
				return nil, errDesktopCatalog
			}
			var id string
			if json.Unmarshal(fields[idField], &id) != nil || strings.TrimSpace(id) == "" {
				return nil, errDesktopCatalog
			}
			id = strings.TrimSpace(id)
			if strings.Contains(id, "*") {
				continue
			}
			fields["id"], _ = json.Marshal(id)
			if manifest {
				if rawLevels, ok := fields["supported_reasoning_levels"]; ok && fields["reasoning_efforts"] == nil {
					var levels []configuredCodexReasoningLevel
					if json.Unmarshal(rawLevels, &levels) == nil && levels != nil {
						options := make([]string, 0, len(levels))
						for _, level := range levels {
							options = append(options, level.Effort)
						}
						fields["reasoning_efforts"], _ = json.Marshal(options)
					}
				}
				if fields["default_reasoning_effort"] == nil && fields["default_reasoning_level"] != nil {
					fields["default_reasoning_effort"] = fields["default_reasoning_level"]
				}
			}
			// Only exact field names can participate, including the ID.
			for key := range fields {
				switch key {
				case "id", "display_name", "supports_tools", "supports_streaming", "supports_vision",
					"supports_image_generation", "supports_reasoning", "input_modalities", "output_modalities",
					"context_window", "max_context_window", "max_output_tokens", "reasoning_efforts",
					"default_reasoning_effort", "supported_endpoints":
				default:
					delete(fields, key)
				}
			}
			clean, err := json.Marshal(fields)
			var h desktopHints
			if err != nil || json.Unmarshal(clean, &h) != nil || h.ID == "" {
				return nil, errDesktopCatalog
			}
			if value, present := fields["supported_endpoints"]; present {
				var endpoints []string
				if json.Unmarshal(value, &endpoints) != nil || endpoints == nil {
					return nil, errDesktopCatalog
				}
				if !slices.Contains(endpoints, "/v1/chat/completions") || slices.Contains(endpoints, "/v1/images/generations") {
					blocked[h.ID] = true
				}
			}
			if h.Images != nil && *h.Images || slices.Contains(h.Output, "image") || isOpenAIImageGenerationModel(h.ID) {
				blocked[h.ID] = true
			}
			if _, seen := byID[h.ID]; !seen {
				order = append(order, h.ID)
			}
			byID[h.ID] = intersectDesktopHints(byID[h.ID], h)
		}
	}
	if group != nil && group.ModelAllowlistEnabled() {
		order = group.ModelAllowlist.FilterForListing(order)
	}
	rows := make([]desktopHints, 0, len(order))
	for _, id := range order {
		if h, ok := byID[id]; ok && !blocked[id] {
			rows = append(rows, h)
		}
	}
	return json.Marshal(struct {
		Data []desktopHints `json:"data"`
	}{rows})
}
