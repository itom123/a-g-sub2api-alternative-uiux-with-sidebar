/**
 * Formatting shared by the engagement page and its customer dialog (views/admin/EngagementView.vue).
 * Amounts arrive in balance units and are shown in yuan through formatCny; probabilities arrive as 0–1.
 */
import type { EngagementCondition, EngagementCustomer, EngagementDriver, EngagementInterval, EngagementSegment, EngagementValueClass } from '@/api/admin/engagement'
import { formatCny } from '@/utils/currency'

type Translate = (key: string, values?: Record<string, unknown>) => string

/** A probability as a whole percentage; tiny and near-certain chances read <1% and >99% rather than 0% and 100%. */
export function percent(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—'
  if (p > 0 && p < 0.005) return '<1%'
  if (p < 1 && p > 0.995) return '>99%'
  return `${Math.round(p * 100)}%`
}

/** A forecast's chance: never certain, so it stops at <1% and >99%. */
export function chance(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—'
  return p < 0.005 ? '<1%' : p > 0.995 ? '>99%' : percent(p)
}

/** Days with one decimal under ten, whole days above; none at all is 0. */
export function days(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value > 0 && value < 10 ? value.toFixed(1) : String(Math.round(value))
}

export function nextTopupText(t: Translate, value: number | null): string {
  if (value === null || value === undefined) return t('engagement.beyond')
  if (value < 1) return t('engagement.today')
  return t('engagement.inDays', { days: days(value) })
}

export function runwayText(t: Translate, runway: number | null): string {
  if (runway === null || runway === undefined) return t('engagement.noBurn')
  return t('engagement.runwayDays', { days: runway >= 365 ? '365+' : days(runway) })
}

/** A forecast amount in whole yuan: fen would promise more than a forecast knows. */
export function roughCny(value: number): string {
  return formatCny(value, 0)
}

/** The 80% interval of a forecast amount, in whole yuan. */
export function rangeCny(interval: EngagementInterval): string {
  return `${roughCny(interval.p10)} – ${roughCny(interval.p90)}`
}

/** How a condition is meant: well while in use, a warning cooling, a loss once silent, nothing yet before the first use. */
export function conditionTone(condition: EngagementCondition): 'good' | 'warn' | 'crit' | 'unknown' {
  switch (condition) {
    case 'rising':
    case 'steady':
    case 'new':
      return 'good'
    case 'cooling':
      return 'warn'
    case 'quiet':
    case 'lapsed':
      return 'crit'
    default:
      return 'unknown'
  }
}

/** The mark of a state, the same as on every other list: filled, a triangle, a cross, or an empty square. */
export function conditionBadge(condition: EngagementCondition): string {
  return { good: 'badge-success', warn: 'badge-warning', crit: 'badge-danger', unknown: 'badge-gray' }[conditionTone(condition)]
}

/** Labels only at the given points of a time axis. The callers name the first and the last, and mirror what is between. The
 *  two at the ends stand inside the plot, so it reaches the room's own lines. */
export function pinTicks(points: number[]) {
  return { ticks: { align: 'inner' as const, autoSkip: false, maxRotation: 0 }, afterBuildTicks: (axis: { ticks: Array<{ value: number }> }) => { axis.ticks = points.map((value) => ({ value })) } }
}

const conditions: EngagementCondition[] = ['rising', 'steady', 'new', 'cooling', 'quiet', 'lapsed', 'not_started']
const segments: EngagementSegment[] = ['growing', 'settled', 'recall', 'win_back', 'convert', 'trial_over', 'start']

/** Mutually exclusive groups; counts and shares always use the full analysed population. */
function breakdown<Key extends string>(keys: Key[], customers: EngagementCustomer[], of: (customer: EngagementCustomer) => Key) {
  return keys.map((key) => {
    const count = customers.filter((customer) => of(customer) === key).length
    return { key, count, share: customers.length ? count / customers.length : 0 }
  })
}
export const conditionBreakdown = (customers: EngagementCustomer[]) => breakdown(conditions, customers, (customer) => customer.condition)
export const segmentBreakdown = (customers: EngagementCustomer[]) => breakdown(segments, customers, (customer) => customer.profile.segment)

/** The share of the expected 30-day spend the first k+1 customers bring, largest first. */
export function spendConcentration(customers: EngagementCustomer[]): number[] {
  const spend = customers.map((customer) => Math.max(0, customer.forecast.spend_30d.mean)).sort((a, b) => b - a)
  const total = spend.reduce((sum, value) => sum + value, 0)
  let run = 0
  return spend.map((value) => (total > 0 ? (run += value) / total : 0))
}

/** The longest of the names as they are set: a Chinese character is an em wide, any other three fifths of one. */
export function widest(names: string[]): string {
  const width = (name: string) => [...name].reduce((sum, letter) => sum + (letter.charCodeAt(0) > 0x2e7f ? 5 : 3), 0)
  return names.reduce((longest, name) => (width(name) > width(longest) ? name : longest), '')
}

export function valueClassShare(customers: EngagementCustomer[], valueClass: EngagementValueClass) {
  const members = customers.filter((customer) => customer.profile.value_class === valueClass)
  return { count: members.length, share: members.reduce((sum, customer) => sum + customer.profile.value_share, 0) }
}

/** Sum first-top-up CDFs: expected distinct customers, never a count of repeat payments or a revenue forecast. */
export function cumulativeTopups(customers: EngagementCustomer[], horizon: 7 | 30): number[] {
  return Array.from({ length: horizon }, (_, day) => customers.reduce((total, customer) => total + (customer.forecast.topup_cdf[day] ?? 0), 0))
}

/** A driver as a phrase: what the input is. Whether it raises or lowers the chance is the arrow before it. */
export function driverText(t: Translate, driver: EngagementDriver, topups: number): string {
  if (driver.feature === 'frequency') return topups ? t('engagement.drivers.frequency', { value: days(driver.value) }) : t('engagement.neverToppedUp')
  return t(`engagement.drivers.${driver.feature}`, { value: formatCny(driver.value) })
}

export type EngagementFilter = 'all' | 'likely' | 'deplete' | 'recall' | 'convert'

/** Whether a customer belongs under a filter: likely to top up within a week, running low, a payer cooling or silent, or in use and never paid. */
export function matchesFilter(customer: EngagementCustomer, filter: EngagementFilter): boolean {
  switch (filter) {
    case 'likely':
      return customer.forecast.p_topup_7d >= 0.5
    case 'deplete':
      return customer.balance > 0 ? customer.forecast.p_deplete_7d >= 0.5 : (customer.runway_days ?? Infinity) < 1
    case 'recall':
      return customer.profile.segment === 'recall' || customer.profile.segment === 'win_back'
    case 'convert':
      return customer.profile.segment === 'convert'
    default:
      return true
  }
}

export function matchesSearch(customer: EngagementCustomer, search: string): boolean {
  const needle = search.trim().toLowerCase()
  if (!needle) return true
  return customer.email.toLowerCase().includes(needle) || customer.username.toLowerCase().includes(needle)
}

/** The busiest three hours as a range, e.g. 20:00–23:00. */
export function hoursRange(hours: number[] | null): string {
  if (!hours?.length) return '—'
  const start = hours[0]!
  const end = (hours[hours.length - 1]! + 1) % 24
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`
  return `${pad(start)}–${end === 0 ? '24:00' : pad(end)}`
}
