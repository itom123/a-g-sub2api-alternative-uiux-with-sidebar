/** How far the prices of one column reach on both sides of their decimal point, in characters. */
export interface PriceExtent { lead: number; tail: number }

function parts(value: string): PriceExtent {
  const point = value.indexOf('.')
  return point < 0 ? { lead: value.length, tail: 0 } : { lead: point, tail: value.length - point }
}

export function priceExtent(values: string[]): PriceExtent {
  return values.map(parts).reduce((most, one) => ({ lead: Math.max(most.lead, one.lead), tail: Math.max(most.tail, one.tail) }), { lead: 0, tail: 0 })
}

/** The room to leave before and after one price, so that its point stands under the points above it. */
export function priceRoom(value: string, extent: PriceExtent): PriceExtent {
  const own = parts(value)
  return { lead: Math.max(0, extent.lead - own.lead), tail: Math.max(0, extent.tail - own.tail) }
}

/** What a cached token costs to write in one context tier, by how long it is kept; empty where there is no price. */
export interface WriteRow { tier: string; write: string; write1h: string; write12h: string }

/** "272K", "1M": a count of tokens as people say it. */
export function tokenCount(count: number): string {
  const short = (value: number) => String(Math.round(value * 100) / 100)
  if (count >= 1_000_000) return `${short(count / 1_000_000)}M`
  if (count >= 1_000) return `${short(count / 1_000)}K`
  return String(count)
}

/**
 * The name of a context tier: its upper limit, or the lower limit of the last one. Tiers are listed from low to high, so
 * ≤100K followed by ≤200K reads as (100K, 200K].
 */
export function contextTier(min: number, max: number | null): string {
  return max == null ? `>${tokenCount(min)}` : `≤${tokenCount(max)}`
}
