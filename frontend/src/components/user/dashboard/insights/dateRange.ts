import type { DashboardRange } from './types'

/** Use the calendar labels as UTC dates. A local day can last 23 or 25 hours. */
export function isDashboardRangeValid({ startDate, endDate }: DashboardRange): boolean {
  const start = Date.parse(startDate + 'T00:00:00Z')
  const end = Date.parse(endDate + 'T00:00:00Z')
  // Both end points count toward the 30-day limit.
  return end >= start && end - start < 30 * 86_400_000
}
