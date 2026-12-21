import type { ModelDefaultPricing } from '@/api/admin/channels'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import { perTokenToMTok } from '@/components/admin/channel/types'
export const referencePriceFields = ['input_price', 'output_price', 'cache_write_price', 'cache_write_1h_price', 'cache_write_12h_price', 'cache_read_price', 'image_input_price', 'image_output_price'] as const
export function referencePricePatch(entry: PricingFormEntry, reference: ModelDefaultPricing): Partial<PricingFormEntry> {
  if (!reference.found || entry.models.length !== 1) return {}
  const patch: Partial<PricingFormEntry> = {}
  if (entry.billing_mode === 'token' && reference.billing_mode !== 'image') {
    for (const field of referencePriceFields) {
      const value = reference[field]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) patch[field] = perTokenToMTok(value)
    }
  } else if (entry.billing_mode === 'image' && reference.billing_mode === 'image' && typeof reference.image_price === 'number' && Number.isFinite(reference.image_price) && reference.image_price >= 0) {
    patch.per_request_price = reference.image_price
  }
  return patch
}
