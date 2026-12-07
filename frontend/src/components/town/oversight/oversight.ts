/**
 * County oversight (县域建设总览, administrators only): the pure rules behind its diagrams and its selection.
 * Every mark of a town's points on the page (the histogram, a row's bar, the selected town's caret) is placed by one
 * log scale, so a town sits at the same x wherever it appears. Conditions keep the site's signal rule: only the
 * troubled states take a signal colour, always beside their icon and word.
 */
import type { AdminTownEntry, TownCondition, TownProsperity } from '@/api/town'
import type { PointsBin, TownAggregate } from '@/api/townOversight'
import { conditionIcon, conditionTone } from '../town'

/** Conditions in the order a county reads: working, rebuilding and new, then the troubled states by severity. */
export const CONDITIONS: TownCondition[] = ['thriving', 'recovering', 'founding', 'hungry', 'famine', 'ruined', 'abandoned']
export const STAGES: TownProsperity['stage'][] = ['starting', 'growing', 'established', 'prosperous']
/** The six prosperity checks, in the order the prosperity card lists them. */
export const CHECKS: Array<keyof TownProsperity['checks']> = ['volume', 'continuity', 'construction', 'production', 'infrastructure', 'supply']

/** How a condition's share is drawn in the county strip (ag-system.css §24 maps each to its fill). */
export type ConditionFill = 'good' | 'neutral' | 'empty' | 'warn' | 'crit' | 'crit-hatched' | 'faded' | 'none'
export function conditionFill(condition: TownCondition | 'unfounded'): ConditionFill {
  switch (condition) {
    case 'thriving': return 'good'
    case 'recovering': return 'neutral'
    case 'founding': return 'empty'
    case 'hungry': return 'warn'
    case 'famine': return 'crit'
    case 'ruined': return 'crit-hatched'
    case 'abandoned': return 'faded'
    default: return 'none'
  }
}
export { conditionIcon, conditionTone }

export interface Share { key: string; count: number; share: number }

/** The county's customers by condition, with the customers who have no town yet last. Shares are of every customer
 * in the scope, so the strip's segments add up to the stated population. */
export function conditionShares(aggregate: TownAggregate): Share[] {
  const total = Math.max(0, aggregate.customers)
  const rows: Share[] = CONDITIONS.map((key) => ({ key, count: aggregate.conditions[key] ?? 0, share: 0 }))
  // A condition the page has no word for yet still counts (under its own key), so the strip never loses towns.
  for (const [key, count] of Object.entries(aggregate.conditions)) {
    if (!CONDITIONS.includes(key as TownCondition) && count) rows.push({ key, count, share: 0 })
  }
  rows.push({ key: 'unfounded', count: Math.max(0, aggregate.unfounded), share: 0 })
  return rows.map((row) => ({ ...row, share: total > 0 ? row.count / total : 0 }))
}

export function stageShares(aggregate: TownAggregate): Share[] {
  const total = Math.max(0, aggregate.stagesCounted)
  return STAGES.map((key) => {
    const count = aggregate.stages[key] ?? 0
    return { key, count, share: total > 0 ? count / total : 0 }
  })
}

/** Points on a log scale (log₁₀(1 + p)), so a hamlet at 12 and a city at 1.2M share one readable axis. */
export interface PointsScale { top: number; at: (points: number) => number }

/** The scale covers the largest town and the histogram's last edge, with a little room past the larger. */
export function pointsScale(max: number, bins: PointsBin[] = []): PointsScale {
  const lastEdge = bins.reduce((edge, bin) => Math.max(edge, bin.from, bin.to ?? 0), 0)
  const top = Math.max(1, (Number.isFinite(max) ? Math.max(0, max) : 0) * 1.25, lastEdge * 1.25, 150_000)
  const span = Math.log10(1 + top)
  return { top, at: (points: number) => Math.max(0, Math.min(1, Math.log10(1 + Math.max(0, Number.isFinite(points) ? points : 0)) / span)) }
}

/** A count for a figure or an axis: whole below 10,000, then K/M/B (DESIGN.md: never a raw long figure). */
export function shortCount(value: number, locale: 'zh' | 'en' = 'zh'): string {
  const v = Number.isFinite(value) ? value : 0
  const size = Math.abs(v)
  if (size < 10_000) return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 0 }).format(Math.round(v))
  const units: Array<[number, string]> = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [unit, name] of units) {
    if (size < unit) continue
    const scaled = v / unit
    const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2
    return `${Number(scaled.toFixed(digits))}${name}`
  }
  return String(v)
}

/** An axis tick: 150, 1.5K, 15K, 150K. */
export function tickLabel(value: number): string {
  if (value < 1000) return String(Math.round(value))
  const units: Array<[number, string]> = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  const [unit, name] = units.find(([size]) => value >= size)!
  return `${Number((value / unit).toFixed(1))}${name}`
}

export interface PlacedBin extends PointsBin { x0: number; x1: number; height: number }

/** Histogram bars on the shared scale; heights are a share of the fullest bin (0–1). */
export function placeBins(bins: PointsBin[], scale: PointsScale): PlacedBin[] {
  const tallest = bins.reduce((most, bin) => Math.max(most, bin.towns), 0)
  return bins
    .filter((bin) => bin.from < scale.top)
    .map((bin) => ({ ...bin, x0: scale.at(bin.from), x1: scale.at(Math.min(bin.to ?? scale.top, scale.top)), height: tallest > 0 ? bin.towns / tallest : 0 }))
}

export interface TierZone { index: number; from: number; to: number; x0: number; x1: number; towns: number }

/** The tiers as zones along the points axis (where each begins, from the engine's ladder), with their town counts. */
export function tierZones(tierFrom: number[], counts: number[], scale: PointsScale): TierZone[] {
  const starts = tierFrom.length ? tierFrom : [0]
  return starts.map((from, index) => {
    const to = starts[index + 1] ?? scale.top
    return { index, from, to, x0: scale.at(from), x1: scale.at(to), towns: counts[index] ?? 0 }
  })
}

/** Which checks a town has met, in the card's order (an empty list before the engine has read the town). */
export function checksMet(prosperity: TownProsperity | undefined): boolean[] {
  return CHECKS.map((check) => Boolean(prosperity?.checks?.[check]))
}

/** A row's place in the whole scope: the server lists by points, 50 to a page. */
export function rankOf(page: number, index: number, size = 50): number {
  return (Math.max(1, page) - 1) * size + index + 1
}

/** "51–100" of a scope, or an empty string when the page holds nothing. */
export function pageSpan(page: number, count: number, size = 50): [number, number] | null {
  if (count <= 0) return null
  const first = (Math.max(1, page) - 1) * size + 1
  return [first, first + count - 1]
}

/** How long ago, in the page's language ("3 分钟前", "2 hours ago"), or an empty string for no time. */
export function sinceText(iso: string | undefined, now: number, locale: 'zh' | 'en'): string {
  if (!iso) return ''
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const seconds = Math.round((at - now) / 1000)
  const format = new Intl.RelativeTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', { numeric: 'auto', style: 'short' })
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [['second', 60], ['minute', 60], ['hour', 24], ['day', 30], ['month', 12]]
  let value = seconds
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return format.format(Math.round(value), unit)
    value /= size
  }
  return format.format(Math.round(value), 'year')
}

/**
 * Where the selection stands after the list or the detail changed. The page keeps one selected customer by id (never
 * a copy of an old row), so a refresh, a search or another page can always say whether the selection is still there.
 *   listed   the selected customer is a row of the page on screen;
 *   outside  the customer exists but the current search or page does not list them;
 *   missing  the server no longer has them as a customer (deleted, or made an administrator);
 *   none     nothing selected.
 */
export type SelectionPlace = 'listed' | 'outside' | 'missing' | 'none'
export function selectionPlace(id: number | null, items: Pick<AdminTownEntry, 'userId'>[], missing: boolean): SelectionPlace {
  if (id === null) return 'none'
  if (missing) return 'missing'
  return items.some((item) => item.userId === id) ? 'listed' : 'outside'
}

/** The neighbour of the selected row in the page, for stepping through towns (−1 previous, 1 next), or null. */
export function stepFrom(id: number | null, items: Pick<AdminTownEntry, 'userId'>[], step: -1 | 1): number | null {
  if (!items.length) return null
  const index = id === null ? -1 : items.findIndex((item) => item.userId === id)
  if (index < 0) return step === 1 ? items[0]!.userId : items[items.length - 1]!.userId
  return items[index + step]?.userId ?? null
}

/** A user id from the address bar (?town=123), or null for anything else. */
export function townParam(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !/^\d{1,18}$/.test(raw)) return null
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
