package service

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

const pricingVisibilityKey = "provider_pricing_visibility_v1"

// Serializes read/modify/write of this one display policy. Billing never reads it.
var pricingVisibilityMu sync.Mutex

type ProviderPricingVisibility struct {
	HiddenProviders []string `json:"hidden_providers"`
	UpdatedAt       string   `json:"updated_at,omitempty"`
}

func (p ProviderPricingVisibility) Hidden(platform string) bool {
	for _, provider := range p.HiddenProviders {
		if provider == platform {
			return true
		}
	}
	return false
}

func (s *SettingService) GetProviderPricingVisibility(ctx context.Context) (ProviderPricingVisibility, error) {
	policy := ProviderPricingVisibility{HiddenProviders: []string{}}
	values, err := s.settingRepo.GetMultiple(ctx, []string{pricingVisibilityKey})
	if err != nil {
		return policy, err
	}
	if raw := values[pricingVisibilityKey]; raw != "" {
		policy = ProviderPricingVisibility{}
		if err := json.Unmarshal([]byte(raw), &policy); err != nil {
			return policy, fmt.Errorf("invalid pricing display policy: %w", err)
		}
		if policy.HiddenProviders == nil {
			return policy, fmt.Errorf("invalid pricing display policy: missing provider list")
		}
		for _, provider := range policy.HiddenProviders {
			if _, ok := domain.LookupPlatform(provider); !ok {
				return policy, fmt.Errorf("invalid pricing display policy: unsupported provider")
			}
		}
	}
	if policy.HiddenProviders == nil {
		policy.HiddenProviders = []string{}
	}
	return policy, nil
}

// SetProviderPricingVisibility changes public price disclosure only, never model
// access, reference prices, channel rows, rates, routing or the billing resolver.
func (s *SettingService) SetProviderPricingVisibility(ctx context.Context, provider string, visible bool) (ProviderPricingVisibility, error) {
	provider = strings.ToLower(strings.TrimSpace(provider))
	if _, ok := domain.LookupPlatform(provider); !ok {
		return ProviderPricingVisibility{}, fmt.Errorf("unsupported provider")
	}
	pricingVisibilityMu.Lock()
	defer pricingVisibilityMu.Unlock()
	policy, err := s.GetProviderPricingVisibility(ctx)
	if err != nil {
		return policy, err
	}
	hidden := make([]string, 0, len(policy.HiddenProviders)+1)
	for _, value := range policy.HiddenProviders {
		if value != provider {
			hidden = append(hidden, value)
		}
	}
	if !visible {
		hidden = append(hidden, provider)
	}
	sort.Strings(hidden)
	policy.HiddenProviders = hidden
	policy.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	raw, err := json.Marshal(policy)
	if err != nil {
		return policy, err
	}
	if err := s.settingRepo.Set(ctx, pricingVisibilityKey, string(raw)); err != nil {
		return policy, err
	}
	return policy, nil
}
