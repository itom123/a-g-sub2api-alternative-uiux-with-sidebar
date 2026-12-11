import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { UserPricingInterval, UserSupportedModelPricing } from '@/api/channels'

export function tokenPricing(overrides: Partial<UserSupportedModelPricing> = {}): UserSupportedModelPricing {
  return {
    billing_mode: 'token', input_price: 3e-6, output_price: 15e-6,
    cache_write_price: 3.75e-6, cache_read_price: 3e-7,
    image_input_price: null, image_output_price: null, per_request_price: null, intervals: [],
    ...overrides
  }
}

export function interval(overrides: Partial<UserPricingInterval> = {}): UserPricingInterval {
  return {
    min_tokens: 0, max_tokens: null, input_price: null, output_price: null,
    cache_write_price: null, cache_read_price: null, per_request_price: null, ...overrides
  }
}

export function tokenModel(overrides: Partial<PlazaModel> = {}): PlazaModel {
  return {
    name: 'model-a', platform: 'anthropic', pricing: tokenPricing(),
    official_pricing: { input_price: 99e-6, output_price: 999e-6, cache_write_price: 44e-6, cache_read_price: 22e-6 },
    ...overrides
  }
}

export function group(overrides: Partial<ModelPlazaGroup> = {}): ModelPlazaGroup {
  return {
    id: 1, name: '标准分组', description: '', platform: 'anthropic', subscription_type: 'standard',
    rate_multiplier: 1, peak_rate_enabled: true, peak_start: '09:00', peak_end: '21:00', peak_rate_multiplier: 10,
    is_exclusive: false, image_rate_independent: false, image_rate_multiplier: 1,
    video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
    models: [tokenModel()], ...overrides
  }
}
