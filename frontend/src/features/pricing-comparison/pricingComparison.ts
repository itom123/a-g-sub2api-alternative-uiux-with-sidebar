import type { ModelPlazaGroup } from '@/api/modelPlaza'
import type { UserPricingInterval, UserSupportedModelPricing } from '@/api/channels'
import { resolveIntervalPrices } from '@/utils/pricing'

export const MAX_COMPARISON_MODELS = 10
export const PRICE_CATEGORIES = [
  { key: 'input', field: 'input_price', multiplier: 'input_multiplier' },
  { key: 'output', field: 'output_price', multiplier: 'output_multiplier' },
  { key: 'cacheRead', field: 'cache_read_price', multiplier: 'cache_read_multiplier' }
] as const
export type PriceCategory = typeof PRICE_CATEGORIES[number]['key']
export type PriceValues = Record<PriceCategory, number | null>
export type PriceScale = 'log' | 'linear'

export interface ComparisonModel {
  id: string
  name: string
  platform: string
  groupId: number
  groupName: string
  /** Actual standard-period, lowest-tier prices in USD per million tokens. */
  prices: PriceValues
  rate: number
  personalRate: boolean
}

export interface ComparisonCatalog {
  models: ComparisonModel[]
  hiddenCount: number
  nonTokenCount: number
  unavailableCount: number
}

export function validPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function baseInterval(pricing: UserSupportedModelPricing): UserPricingInterval | undefined {
  const first = [...(pricing.intervals ?? [])]
    .filter(iv => validPrice(iv.min_tokens) && (iv.max_tokens == null || (validPrice(iv.max_tokens) && iv.max_tokens >= iv.min_tokens)))
    .sort((a, b) => a.min_tokens - b.min_tokens)[0]
  // A list containing only long-context overrides must not replace the delivered flat base.
  return first?.min_tokens === 0 ? first : undefined
}

/** Never fall back to official/reference pricing. Validate before and after interval resolution. */
function paidPrices(pricing: UserSupportedModelPricing, rate: number): PriceValues {
  const first = baseInterval(pricing)
  const safeBase = { ...pricing }
  for (const category of PRICE_CATEGORIES) {
    safeBase[category.field] = validPrice(pricing[category.field]) ? pricing[category.field] : null
  }
  const resolved = first ? resolveIntervalPrices(first, safeBase) : safeBase
  const prices = {} as PriceValues
  for (const category of PRICE_CATEGORIES) {
    const absolute = first?.[category.field]
    const relative = first?.[category.multiplier]
    const invalidRule = (absolute != null && !validPrice(absolute)) ||
      (absolute == null && relative != null && !validPrice(relative))
    const raw = resolved[category.field]
    const paid = !invalidRule && validPrice(raw) ? raw * rate * 1e6 : null
    prices[category.key] = validPrice(paid) ? paid : null
  }
  return prices
}

export function buildComparisonCatalog(groups: ModelPlazaGroup[]): ComparisonCatalog {
  const catalog: ComparisonCatalog = { models: [], hiddenCount: 0, nonTokenCount: 0, unavailableCount: 0 }
  const seen = new Set<string>()
  for (const group of groups) {
    for (const model of group.models) {
      // This gate deliberately precedes every read of either pricing payload.
      if (model.pricing_hidden) {
        catalog.hiddenCount++
        continue
      }
      const pricing = model.pricing
      if (!pricing) {
        catalog.unavailableCount++
        continue
      }
      // Match the full table's legacy default, while excluding every explicit non-token unit.
      if ((pricing.billing_mode || 'token') !== 'token') {
        catalog.nonTokenCount++
        continue
      }
      const rate = model.rate_multiplier ?? group.user_rate_multiplier ?? group.rate_multiplier
      if (!validPrice(rate)) {
        catalog.unavailableCount++
        continue
      }
      const prices = paidPrices(pricing, rate)
      if (!Object.values(prices).some(validPrice)) {
        catalog.unavailableCount++
        continue
      }
      const id = JSON.stringify([group.id, model.platform, model.name])
      if (seen.has(id)) continue
      seen.add(id)
      catalog.models.push({
        id, name: model.name, platform: model.platform, groupId: group.id, groupName: group.name,
        prices, rate, personalRate: model.rate_multiplier == null && group.user_rate_multiplier != null
      })
    }
  }
  return catalog
}

function extent(model: ComparisonModel, direction: 'min' | 'max'): number {
  const values = Object.values(model.prices).filter(validPrice)
  return direction === 'min' ? Math.min(...values) : Math.max(...values)
}

/** Start with actual price extremes, then diversify the actual platforms/groups and price range. */
export function defaultModelSelection(models: ComparisonModel[], limit = 6): string[] {
  const target = Math.min(models.length, MAX_COMPARISON_MODELS, Math.max(0, limit))
  if (!target) return []
  const low = [...models].sort((a, b) => extent(a, 'min') - extent(b, 'min') || a.id.localeCompare(b.id))
  const high = [...models].sort((a, b) => extent(b, 'max') - extent(a, 'max') || a.id.localeCompare(b.id))
  const selected: ComparisonModel[] = []
  const add = (model: ComparisonModel) => {
    if (selected.length < target && !selected.some(item => item.id === model.id)) selected.push(model)
  }
  add(low[0])
  add(high[0])
  for (const model of low) if (!selected.some(item => item.platform === model.platform)) add(model)
  for (const model of low) if (!selected.some(item => item.groupId === model.groupId)) add(model)
  for (let i = 1; i < target; i++) add(low[Math.round(i * (low.length - 1) / target)])
  for (const model of low) add(model)
  return selected.map(model => model.id)
}

export function reconcileModelSelection(ids: string[], models: ComparisonModel[]): string[] {
  const available = new Set(models.map(model => model.id))
  return [...new Set(ids)].filter(id => available.has(id)).slice(0, MAX_COMPARISON_MODELS)
}

export interface PriceAxis {
  mode: PriceScale
  min: number
  max: number
  ticks: number[]
  hasPositive: boolean
  /** Fraction of positive scale; null is absent. Zero has its own lane in the 3D view. */
  fraction: (value: number | null) => number | null
}

export function createPriceAxis(values: Array<number | null>, mode: PriceScale): PriceAxis {
  const positives = values.filter((value): value is number => validPrice(value) && value > 0)
  if (!positives.length) {
    return { mode, min: 0, max: 0, ticks: [], hasPositive: false, fraction: value => value === 0 ? 0 : null }
  }
  const minimum = Math.min(...positives)
  const maximum = Math.max(...positives)
  if (mode === 'linear') {
    const power = 10 ** Math.floor(Math.log10(maximum)) || maximum
    const ratio = maximum / power
    const computedStep = (ratio <= 2 ? 0.5 : ratio <= 5 ? 1 : 2) * power
    const step = computedStep || maximum
    const roundedUpper = Math.ceil(maximum / step) * step
    const upper = Number.isFinite(roundedUpper) ? roundedUpper : maximum
    const ticks = Array.from({ length: Math.floor(upper / step) + 1 }, (_, i) => Number((i * step).toPrecision(14))).filter(Number.isFinite)
    if (ticks[ticks.length - 1] < upper && Number.isFinite(upper)) ticks.push(upper)
    return {
      mode, min: 0, max: upper, ticks, hasPositive: true,
      fraction: value => validPrice(value) ? value / upper : null
    }
  }
  let lowerExponent = Math.floor(Math.log10(minimum))
  let upperExponent = Math.ceil(Math.log10(maximum))
  if (lowerExponent === upperExponent) {
    lowerExponent--
    upperExponent++
  }
  // Bound tick count, while keeping each tick at its true logarithmic location.
  const step = Math.max(1, Math.ceil((upperExponent - lowerExponent) / 5))
  const exponents: number[] = []
  for (let exponent = lowerExponent; exponent <= upperExponent; exponent += step) exponents.push(exponent)
  if (exponents[exponents.length - 1] !== upperExponent) exponents.push(upperExponent)
  const min = 10 ** lowerExponent || minimum
  const max = Number.isFinite(10 ** upperExponent) ? 10 ** upperExponent : maximum
  const lowerLog = Math.log10(min)
  const upperLog = Math.log10(max)
  const ticks = exponents.map(exponent => 10 ** exponent).filter(value => Number.isFinite(value) && value > 0)
  if (ticks[0] !== min) ticks.unshift(min)
  if (ticks[ticks.length - 1] !== max) ticks.push(max)
  return {
    mode, min, max, ticks, hasPositive: true,
    fraction: value => {
      if (!validPrice(value)) return null
      if (value === 0) return 0
      // The small positive offset leaves even the lowest priced positive point visible.
      return 0.06 + 0.94 * (Math.log10(value) - lowerLog) / (upperLog - lowerLog)
    }
  }
}

/** Full useful numeric precision, without tiny values being rounded into a false zero. */
export function exactPrice(value: number | null): string {
  return value == null ? '未提供' : Number(value.toPrecision(15)).toString()
}

export function compactPrice(value: number): string {
  if (value === 0) return '0'
  if (value >= 1e6) return `${Number((value / 1e6).toPrecision(3))}M`
  if (value >= 1e3) return `${Number((value / 1e3).toPrecision(3))}K`
  if (value < 0.001) return value.toExponential(0)
  return Number(value.toPrecision(3)).toString()
}

export interface Point3 { x: number; y: number; z: number }
export interface Point2 { x: number; y: number; depth: number }
export interface Camera { yaw: number; pitch: number; zoom: number }
export const DEFAULT_CAMERA: Camera = { yaw: -0.35, pitch: 0.32, zoom: 1 }

export function rotatePoint(point: Point3, camera: Camera): Point2 {
  const x = point.x * Math.cos(camera.yaw) + point.z * Math.sin(camera.yaw)
  const z = -point.x * Math.sin(camera.yaw) + point.z * Math.cos(camera.yaw)
  const centeredY = point.y - 1.1
  return {
    x,
    y: centeredY * Math.cos(camera.pitch) - z * Math.sin(camera.pitch),
    depth: centeredY * Math.sin(camera.pitch) + z * Math.cos(camera.pitch)
  }
}

/** Fit the entire rotating data volume, not one preferred camera pose. */
export function createProjection(camera: Camera, width: number, height: number, horizontalStretch = 1): (point: Point3) => Point2 {
  const corners: Point2[] = []
  for (const x of [-1.45, 1.45]) for (const y of [-0.34, 2.25]) for (const z of [-1, 1]) {
    corners.push(rotatePoint({ x: x * horizontalStretch, y, z }, camera))
  }
  const minX = Math.min(...corners.map(point => point.x))
  const maxX = Math.max(...corners.map(point => point.x))
  const minY = Math.min(...corners.map(point => point.y))
  const maxY = Math.max(...corners.map(point => point.y))
  const scale = Math.min((width - 110) / (maxX - minX), (height - 65) / (maxY - minY)) * 0.8 * camera.zoom
  return point => {
    const rotated = rotatePoint(point, camera)
    return {
      x: 65 + (width - 100) / 2 + (rotated.x - (minX + maxX) / 2) * scale,
      y: 22 + (height - 65) / 2 - (rotated.y - (minY + maxY) / 2) * scale,
      depth: rotated.depth
    }
  }
}
