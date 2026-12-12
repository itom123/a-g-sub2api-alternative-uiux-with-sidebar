package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

const SettingKeyGlobalReasoningEffort = "global_reasoning_effort_settings"

// GlobalReasoningEffortSettings is inherited at request time, never copied into groups.
// Mappings are evaluated in their saved order after explicit group exceptions.
type GlobalReasoningEffortSettings struct {
	Enabled  bool                     `json:"enabled"`
	Mappings []ReasoningEffortMapping `json:"mappings"`
}

type cachedGlobalReasoningEffort struct {
	settings GlobalReasoningEffortSettings
	expires  time.Time
}

func cloneGlobalReasoningEffort(value GlobalReasoningEffortSettings) *GlobalReasoningEffortSettings {
	value.Mappings = append([]ReasoningEffortMapping{}, value.Mappings...)
	return &value
}

func normalizeGlobalReasoningEffort(value GlobalReasoningEffortSettings) (*GlobalReasoningEffortSettings, error) {
	mappings, err := NormalizeReasoningEffortMappings(PlatformComposite, value.Mappings)
	if err != nil {
		return nil, err
	}
	return &GlobalReasoningEffortSettings{Enabled: value.Enabled, Mappings: mappings}, nil
}

func (s *SettingService) GetGlobalReasoningEffortSettings(ctx context.Context) (*GlobalReasoningEffortSettings, error) {
	if s == nil || s.settingRepo == nil {
		return cloneGlobalReasoningEffort(GlobalReasoningEffortSettings{}), nil
	}
	s.globalReasoningEffortMu.Lock()
	defer s.globalReasoningEffortMu.Unlock()
	if cached := s.globalReasoningEffortCache; cached != nil && time.Now().Before(cached.expires) {
		return cloneGlobalReasoningEffort(cached.settings), nil
	}
	raw, err := s.settingRepo.GetValue(ctx, SettingKeyGlobalReasoningEffort)
	if err != nil && !errors.Is(err, ErrSettingNotFound) {
		return nil, fmt.Errorf("get global reasoning effort settings: %w", err)
	}
	var value GlobalReasoningEffortSettings
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &value); err != nil {
			return nil, fmt.Errorf("decode global reasoning effort settings: %w", err)
		}
	}
	normalized, err := normalizeGlobalReasoningEffort(value)
	if err != nil {
		return nil, fmt.Errorf("invalid global reasoning effort settings: %w", err)
	}
	s.globalReasoningEffortCache = &cachedGlobalReasoningEffort{settings: *normalized, expires: time.Now().Add(30 * time.Second)}
	return cloneGlobalReasoningEffort(*normalized), nil
}

func (s *SettingService) SetGlobalReasoningEffortSettings(ctx context.Context, value GlobalReasoningEffortSettings) (*GlobalReasoningEffortSettings, error) {
	normalized, err := normalizeGlobalReasoningEffort(value)
	if err != nil {
		return nil, err
	}
	data, err := json.Marshal(normalized)
	if err != nil {
		return nil, err
	}
	s.globalReasoningEffortMu.Lock()
	defer s.globalReasoningEffortMu.Unlock()
	if err := s.settingRepo.Set(ctx, SettingKeyGlobalReasoningEffort, string(data)); err != nil {
		return nil, err
	}
	s.globalReasoningEffortCache = &cachedGlobalReasoningEffort{settings: *normalized, expires: time.Now().Add(30 * time.Second)}
	return cloneGlobalReasoningEffort(*normalized), nil
}

type globalReasoningEffortContextKey struct{}

// WithGlobalReasoningEffortSettings freezes an immutable policy snapshot for a
// request (or WebSocket session), including all retries and composite attempts.
func WithGlobalReasoningEffortSettings(ctx context.Context, settings *GlobalReasoningEffortSettings) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if settings == nil || !settings.Enabled {
		return ctx
	}
	return context.WithValue(ctx, globalReasoningEffortContextKey{}, cloneGlobalReasoningEffort(*settings))
}

func InheritGlobalReasoningEffortMappings(ctx context.Context, group []ReasoningEffortMapping) []ReasoningEffortMapping {
	if ctx == nil {
		return group
	}
	settings, _ := ctx.Value(globalReasoningEffortContextKey{}).(*GlobalReasoningEffortSettings)
	if settings == nil || !settings.Enabled || len(settings.Mappings) == 0 {
		return group
	}
	result := append([]ReasoningEffortMapping{}, group...)
	for _, mapping := range settings.Mappings {
		mapping.Global = true
		result = append(result, mapping)
	}
	return result
}
