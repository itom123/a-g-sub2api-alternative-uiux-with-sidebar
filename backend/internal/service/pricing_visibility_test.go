//go:build unit

package service

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
)

type visibilityRepo struct {
	SettingRepository
	mu     sync.Mutex
	values map[string]string
	writes []string
	err    error
}

func (r *visibilityRepo) GetMultiple(_ context.Context, _ []string) (map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := map[string]string{}
	for k, v := range r.values {
		out[k] = v
	}
	return out, r.err
}
func (r *visibilityRepo) Set(_ context.Context, key, value string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.err != nil {
		return r.err
	}
	r.values[key] = value
	r.writes = append(r.writes, key)
	return nil
}

func TestProviderPricingVisibilityPersistenceAndBillingIsolation(t *testing.T) {
	r := &visibilityRepo{values: map[string]string{"model_pricing": "untouched"}}
	s := &SettingService{settingRepo: r}
	ctx := context.Background()
	policy, err := s.GetProviderPricingVisibility(ctx)
	require.NoError(t, err)
	require.Empty(t, policy.HiddenProviders)
	require.Empty(t, r.writes)
	policy, err = s.SetProviderPricingVisibility(ctx, "openai", false)
	require.NoError(t, err)
	require.True(t, policy.Hidden("openai"))
	require.NotEmpty(t, policy.UpdatedAt)
	reloaded := &SettingService{settingRepo: r}
	policy, err = reloaded.GetProviderPricingVisibility(ctx)
	require.NoError(t, err)
	require.True(t, policy.Hidden("openai"))
	policy, err = reloaded.SetProviderPricingVisibility(ctx, "openai", true)
	require.NoError(t, err)
	require.False(t, policy.Hidden("openai"))
	require.Equal(t, "untouched", r.values["model_pricing"])
	require.Equal(t, []string{pricingVisibilityKey, pricingVisibilityKey}, r.writes)
	_, err = s.SetProviderPricingVisibility(ctx, "invented-provider", false)
	require.Error(t, err)
	require.Len(t, r.writes, 2)
}

func TestProviderPricingVisibilityConcurrentUpdatesAndFailClosed(t *testing.T) {
	r := &visibilityRepo{values: map[string]string{}}
	s := &SettingService{settingRepo: r}
	var wg sync.WaitGroup
	for _, provider := range []string{"openai", "anthropic"} {
		wg.Add(1)
		go func(p string) {
			defer wg.Done()
			_, err := s.SetProviderPricingVisibility(context.Background(), p, false)
			if err != nil {
				t.Error(err)
			}
		}(provider)
	}
	wg.Wait()
	policy, err := s.GetProviderPricingVisibility(context.Background())
	require.NoError(t, err)
	require.ElementsMatch(t, []string{"openai", "anthropic"}, policy.HiddenProviders)
	r.values[pricingVisibilityKey] = "invalid-json"
	_, err = s.GetProviderPricingVisibility(context.Background())
	require.Error(t, err)
	for _, invalid := range []string{`{}`, `{"hidden_providers":null}`, `{"hidden_providers":["invented"]}`} {
		r.values[pricingVisibilityKey] = invalid
		_, err = s.GetProviderPricingVisibility(context.Background())
		require.Error(t, err)
	}
	r.err = errors.New("unavailable")
	_, err = s.GetProviderPricingVisibility(context.Background())
	require.Error(t, err)
}
