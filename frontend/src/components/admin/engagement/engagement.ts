/**
 * Formatting shared by the engagement page and its customer dialog (views/admin/EngagementView.vue).
 * Amounts arrive in balance units and are shown in yuan through formatCny; probabilities arrive as 0–1.
 */
import type { EngagementCondition, EngagementCustomer, EngagementDriver } from '@/api/admin/engagement'

type Translate = (key: string, values?: Record<string, unknown>) => string

/** A probability as a whole percentage; tiny and near-certain chances read <1% and >99% rather than 0% and 100%. */
export function percent(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—'
  if (p > 0 && p < 0.005) return '<1%'
  if (p < 1 && p > 0.995) return '>99%'
  return `${Math.round(p * 100)}%`
}

/** Days with one decimal under ten, whole days above. */
export function days(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value < 10 ? value.toFixed(1) : String(Math.round(value))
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

/** The signal a condition takes: teal while engaged, orange cooling, coral lapsing, ink once dormant. */
export function conditionTone(condition: EngagementCondition): 'good' | 'warn' | 'crit' | 'unknown' {
  switch (condition) {
    case 'thriving':
    case 'recovering':
      return 'good'
    case 'cooling':
      return 'warn'
    case 'lapsing':
    case 'lapsed':
      return 'crit'
    default:
      return 'unknown'
  }
}

export function conditionSignal(condition: EngagementCondition): 'go' | 'caution' | 'stop' {
  const tone = conditionTone(condition)
  return tone === 'good' ? 'go' : tone === 'warn' ? 'caution' : 'stop'
}

/** Mutually exclusive states; counts and shares always use the full analysed population. */
export function conditionBreakdown(customers: EngagementCustomer[]) {
  const conditions: EngagementCondition[] = ['thriving', 'recovering', 'cooling', 'lapsing', 'lapsed', 'dormant']
  return conditions.map((condition) => {
    const count = customers.filter((customer) => customer.condition === condition).length
    return { condition, count, share: customers.length ? count / customers.length : 0 }
  })
}

/** Sum first-top-up CDFs: expected distinct customers, never a count of repeat payments or a revenue forecast. */
export function cumulativeTopups(customers: EngagementCustomer[], horizon: 7 | 30): number[] {
  return Array.from({ length: horizon }, (_, day) => customers.reduce((total, customer) => total + (customer.forecast.topup_cdf[day] ?? 0), 0))
}

/** A driver as a sentence: what the input is, and whether it raises (up) or lowers (down) the chance. */
export function driverText(t: Translate, driver: EngagementDriver): string {
  const direction = driver.effect > 0 ? 'up' : 'down'
  const value = driver.feature === 'runway' && driver.value >= 365 ? '365+' : days(driver.value)
  const reference = driver.reference === undefined ? '' : days(driver.reference)
  return t(`engagement.drivers.${driver.feature}.${direction}`, { value, reference })
}

export type EngagementFilter = 'all' | 'likely' | 'deplete' | 'risk'

/** Whether a customer belongs under a filter: likely to top up within a week, running low, or may have lapsed. */
export function matchesFilter(customer: EngagementCustomer, filter: EngagementFilter): boolean {
  switch (filter) {
    case 'likely':
      return customer.forecast.p_topup_7d >= 0.5
    case 'deplete':
      return customer.balance > 0 ? customer.forecast.p_deplete_7d >= 0.5 : (customer.runway_days ?? Infinity) < 1
    case 'risk':
      return customer.p_alive < 0.5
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
