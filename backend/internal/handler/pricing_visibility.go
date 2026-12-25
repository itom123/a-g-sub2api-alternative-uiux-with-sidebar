package handler

import "github.com/Wei-Shaw/sub2api/internal/service"

func redactPlazaProviderPricing(groups []modelPlazaGroup, policy service.ProviderPricingVisibility) {
	for i := range groups {
		for j := range groups[i].Models {
			model := &groups[i].Models[j]
			if !policy.Hidden(model.Platform) {
				continue
			}
			model.PricingHidden = true
			model.Pricing = nil
			model.OfficialPricing = nil
			model.RateMultiplier = nil
			model.TimePricing = nil
			model.CacheWrite12hPrices = nil
			model.LongContextBasis = ""
		}
	}
}

func redactChannelProviderPricing(channels []userAvailableChannel, policy service.ProviderPricingVisibility) {
	for i := range channels {
		for j := range channels[i].Platforms {
			for k := range channels[i].Platforms[j].SupportedModels {
				model := &channels[i].Platforms[j].SupportedModels[k]
				if policy.Hidden(model.Platform) {
					model.Pricing = nil
					model.PricingHidden = true
				}
			}
		}
	}
}
