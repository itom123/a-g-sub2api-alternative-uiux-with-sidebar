//go:build unit

package handler

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestToModelPlazaGroupDTO_OfficialPriceProvidersShowRateOne(t *testing.T) {
	g := service.PlazaGroup{ID: 31, Platform: service.PlatformComposite, RateMultiplier: 0.27, Models: []service.PlazaModel{
		{Name: "deepseek-flash", Platform: service.PlatformDeepseek}, {Name: "gpt-5.4", Platform: service.PlatformOpenAI}, {Name: "kimi-k3", Platform: service.PlatformKimi},
	}}
	groups := []modelPlazaGroup{toModelPlazaGroupDTO(&g, map[int64]float64{31: 0.225})}
	require.NotNil(t, groups[0].Models[0].RateMultiplier)
	require.Equal(t, 1.0, *groups[0].Models[0].RateMultiplier)
	require.Nil(t, groups[0].Models[1].RateMultiplier)
	require.NotNil(t, groups[0].Models[2].RateMultiplier)

	redactPlazaProviderPricing(groups, service.ProviderPricingVisibility{HiddenProviders: []string{service.PlatformKimi}})
	require.Nil(t, groups[0].Models[2].RateMultiplier, "a hidden provider shows no rate")
}
