import type { ModelPlazaGroup, PlazaCacheWritePrice, PlazaModel, PlazaOfficialPricing } from '@/api/modelPlaza'
import type { UserPricingInterval, UserSupportedModelPricing } from '@/api/channels'
import { contextTier } from '@/components/modelPlaza/priceFigure'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO, REASONING_EFFORT_LEVELS } from '@/constants/channel'
import { resolveIntervalPrices } from '@/utils/pricing'

/** The complete price list of one model in one group: a row for each kind of token, a column for each context tier. */
export const SHEET_ROWS = [
  ['input', 'input_price'], ['output', 'output_price'], ['cacheRead', 'cache_read_price'],
  ['write', 'cache_write_price'], ['write1h', 'cache_write_1h_price'], ['write12h', 'cache_write_12h_price'],
] as const
export type SheetRowKey = typeof SHEET_ROWS[number][0] | 'imageInput' | 'imageOutput'
export interface SheetRow { key: SheetRowKey; paid: Array<number | null>; official: Array<number | null> }
export interface PriceSheet {
  /** Empty where the context changes nothing. */
  tiers: string[]
  rows: SheetRow[]
  /** Only what lies over a tier's limit is billed at the higher price, not the whole request. */
  marginal: boolean
  /** The provider asks more for long contexts and this group does not. */
  flat: boolean
  efforts: Array<[string, number]>
}

type Prices = UserSupportedModelPricing | PlazaOfficialPricing
const PLAIN = { cache_write_1h_price: null, cache_write_12h_price: null, per_request_price: null }

/** The tiers from zero tokens up. Where only longer contexts have a price of their own, the basic price is the first tier. */
function tiersOf(prices: Prices | null, twelve: PlazaCacheWritePrice[]): UserPricingInterval[] {
  if (!prices) return []
  const basic = { ...PLAIN, ...prices } as unknown as UserPricingInterval
  let tiers = [...(prices.intervals ?? [])].sort((a, b) => a.min_tokens - b.min_tokens).map(tier => resolveIntervalPrices(tier, prices))
  if (tiers.length && tiers[0]!.min_tokens > 0) tiers = [{ ...basic, min_tokens: 0, max_tokens: tiers[0]!.min_tokens, tier_label: undefined }, ...tiers]
  // The server lists the 12-hour prices apart, by the same limits.
  if (!tiers.length && twelve.length > 1) tiers = twelve.map(kept => ({ ...basic, min_tokens: kept.min_tokens, max_tokens: kept.max_tokens, tier_label: undefined }))
  if (!tiers.length) tiers = [{ ...basic, min_tokens: 0, max_tokens: null }]
  return tiers.map(tier => ({ ...tier, cache_write_12h_price: twelve.find(kept => kept.min_tokens === tier.min_tokens)?.price ?? tier.cache_write_12h_price }))
}

export function priceSheet(model: PlazaModel, rate: number): PriceSheet {
  const paid = tiersOf(model.pricing, model.cache_write_12h_prices ?? [])
  const official = tiersOf(model.official_pricing, model.official_pricing?.cache_write_12h_prices ?? [])
  /** The official tier that holds where the paid one begins. */
  const beside = (tier: UserPricingInterval) => [...official].reverse().find(entry => entry.min_tokens <= tier.min_tokens)
  const rows: SheetRow[] = SHEET_ROWS.map(([key, field]) => ({
    key,
    paid: paid.map(tier => tier[field] == null ? null : tier[field]! * 1e6 * rate),
    official: paid.map(tier => { const value = beside(tier)?.[field]; return value == null ? null : value * 1e6 }),
  }))
  for (const [key, field] of [['imageInput', 'image_input_price'], ['imageOutput', 'image_output_price']] as const) {
    const value = model.pricing?.[field]
    if (value) rows.push({ key, paid: paid.map(() => value * 1e6 * rate), official: paid.map(() => null) })
  }
  const efforts = REASONING_EFFORT_LEVELS.flatMap(level => {
    const value = model.pricing?.reasoning_effort_multipliers?.[level]
    return typeof value === 'number' && value > 0 && value !== 1 ? [[level, value] as [string, number]] : []
  })
  return {
    tiers: paid.length > 1 ? paid.map(tier => tier.tier_label || contextTier(tier.min_tokens, tier.max_tokens)) : [],
    rows: rows.filter(row => row.key === 'input' || row.key === 'output' || row.key === 'cacheRead' || row.paid.some(value => value != null)),
    marginal: model.long_context_basis === 'marginal', flat: paid.length === 1 && official.length > 1, efforts,
  }
}

/** A main figure with what belongs under it: the provider's own price, and the same two for every longer context. */
export interface PayFigure { key: 'input' | 'output'; usd: number | null; official: number | null; tiers: Array<{ name: string; usd: number | null; official: number | null }>; flat: boolean }
export function payFigures(model: PlazaModel, rate: number): PayFigure[] {
  const sheet = priceSheet(model, rate)
  return (['input', 'output'] as const).map(key => {
    const row = sheet.rows.find(entry => entry.key === key)!
    return { key, usd: row.paid[0] ?? null, official: row.official[0] ?? null, flat: sheet.flat, tiers: sheet.tiers.slice(1).map((name, index) => ({ name, usd: row.paid[index + 1] ?? null, official: row.official[index + 1] ?? null })) }
  })
}

/** The provider's own price list, with the provider's own tiers, whatever a group makes of them. */
export const officialModel = (model: PlazaModel): PlazaModel => ({ ...model, pricing: model.official_pricing as unknown as PlazaModel['pricing'], cache_write_12h_prices: model.official_pricing?.cache_write_12h_prices })
export const officialSheet = (model: PlazaModel) => priceSheet(officialModel(model), 1)

/** What an image, a second of video or a call costs, for models that are not billed by the token. */
export interface UnitPrice { unit: 'image' | 'second' | 'request'; prices: Array<{ tier: string; usd: number }> }
export function unitPrice(model: PlazaModel, group: ModelPlazaGroup): UnitPrice | null {
  const mode = model.pricing?.billing_mode
  if (!model.pricing || !mode || mode === 'token') return null
  const rate = model.rate_multiplier ?? (mode === BILLING_MODE_VIDEO && group.video_rate_independent ? Math.max(0, group.video_rate_multiplier)
    : mode === BILLING_MODE_IMAGE && group.image_rate_independent ? group.image_rate_multiplier : group.user_rate_multiplier ?? group.rate_multiplier)
  const tiers = (model.pricing.intervals ?? []).filter(tier => tier.per_request_price != null)
  const prices = tiers.length ? tiers.map(tier => ({ tier: tier.tier_label || contextTier(tier.min_tokens, tier.max_tokens), usd: tier.per_request_price! * rate }))
    : model.pricing.per_request_price != null ? [{ tier: '', usd: model.pricing.per_request_price * rate }] : []
  return prices.length ? { unit: mode === BILLING_MODE_VIDEO ? 'second' : mode === BILLING_MODE_IMAGE ? 'image' : 'request', prices } : null
}
