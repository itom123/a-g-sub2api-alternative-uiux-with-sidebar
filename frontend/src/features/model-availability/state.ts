import type { MonitorCoverage, MonitorMatrixRow, MonitorMetric } from '@/api/channelMonitorV2'
import type { StatusState } from '@/components/user/monitor/statusCells'

export type Availability = 'available' | 'issues' | 'stale'
export function observed(metric: MonitorMetric) {
  return metric.has_observation === true || metric.request_count > 0 || metric.success_requests > 0 || metric.error_requests > 0
}
/** Whether the data is too old, or its reading failed, to speak for the present. */
export function outdated(coverage: MonitorCoverage, now: number, failed = false): boolean {
  const through = Date.parse(coverage.data_through)
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  return failed || !Number.isFinite(through) || through <= 0 || through - now > 300_000 || now - through > ageLimit || coverage.aggregation_lag_seconds > 900
}
/**
 * How a model did in its newest minute with a request; null where the window has none. Such a model has no state, so the
 * page leaves it out (owner, 25 December 2026: the "not yet observed" state never told anyone anything, hide it for good).
 */
export function availability(row: MonitorMatrixRow, coverage: MonitorCoverage | undefined, now: number, failed = false): { state: Availability; observedAt: string | null; recent: boolean } | null {
  if (!coverage) return null
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  const last = [...(row.buckets ?? [])].filter(bucket => observed(bucket.metrics)).sort((a, b) => Date.parse(b.bucket_start) - Date.parse(a.bucket_start))[0]
  if (!last || !Number.isFinite(Date.parse(last.bucket_start))) return null
  if (outdated(coverage, now, failed) || Date.parse(last.bucket_start) - now > 300_000) return { state: 'stale', observedAt: null, recent: false }
  return { state: verdict(row, last), observedAt: last.bucket_start, recent: now - Date.parse(last.bucket_start) <= ageLimit }
}

/**
 * The server judges a minute, or the whole window, only from its minimum sample on. Below that the requests speak for
 * themselves: with most of them answered the model works.
 */
function verdict(row: MonitorMatrixRow, bucket: MonitorMatrixRow['buckets'][number]) {
  const judged = [bucket.health.error_rate, row.health.error_rate].find(state => state !== 'unknown')
  if (judged) return judged === 'healthy' ? 'available' : 'issues'
  return bucket.metrics.error_rate >= 0.5 ? 'issues' : 'available'
}

export const WINDOW_MS = 90 * 60_000

export interface AvailabilityCell { state: Extract<StatusState, 'ok' | 'issue' | 'none'>; start: number; end: number }

/**
 * The window as `count` equal cells, the oldest first and the last one ending where the data ends: the same times for
 * every row, so the rows' cells line up. A cell takes the worst its minutes say, by the rule of `availability`.
 */
export function availabilityCells(row: MonitorMatrixRow, coverage: MonitorCoverage | undefined, count = 30): AvailabilityCell[] {
  const end = Date.parse(coverage?.data_through ?? '')
  if (!Number.isFinite(end) || end <= 0) return []
  const start = end - WINDOW_MS
  const step = WINDOW_MS / count
  const cells: AvailabilityCell[] = Array.from({ length: count }, (_, index) => ({ state: 'none', start: start + index * step, end: start + (index + 1) * step }))
  const weight = { none: 0, ok: 1, issue: 2 } as const
  for (const bucket of row.buckets ?? []) {
    const at = Date.parse(bucket.bucket_start)
    if (!(at >= start && at <= end) || !observed(bucket.metrics)) continue
    // The newest minute may begin exactly where the data ends: it belongs to the last cell.
    const cell = cells[Math.min(count - 1, Math.floor((at - start) / step))]
    const state = verdict(row, bucket) === 'available' ? 'ok' : 'issue'
    if (weight[state] > weight[cell.state]) cell.state = state
  }
  return cells
}
