import type { MonitorCoverage, MonitorMatrixRow, MonitorMetric } from '@/api/channelMonitorV2'
import type { StatusState } from '@/components/user/monitor/statusCells'

export type Availability = 'available' | 'issues' | 'unknown' | 'stale'
export function observed(metric: MonitorMetric) {
  return metric.has_observation === true || metric.request_count > 0 || metric.success_requests > 0 || metric.error_requests > 0
}
/** Whether the data is too old, or its reading failed, to speak for the present. */
export function outdated(coverage: MonitorCoverage, now: number, failed = false): boolean {
  const through = Date.parse(coverage.data_through)
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  return failed || !Number.isFinite(through) || through <= 0 || through - now > 300_000 || now - through > ageLimit || coverage.aggregation_lag_seconds > 900
}
export function availability(row: MonitorMatrixRow, coverage: MonitorCoverage | undefined, now: number, failed = false): { state: Availability; observedAt: string | null } {
  if (!coverage) return { state: 'unknown', observedAt: null }
  if (outdated(coverage, now, failed)) return { state: 'stale', observedAt: null }
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  const last = [...(row.buckets ?? [])].filter(bucket => observed(bucket.metrics)).sort((a, b) => Date.parse(b.bucket_start) - Date.parse(a.bucket_start))[0]
  if (!last || !Number.isFinite(Date.parse(last.bucket_start))) return { state: 'unknown', observedAt: null }
  if (Date.parse(last.bucket_start) - now > 300_000) return { state: 'stale', observedAt: null }
  if (now - Date.parse(last.bucket_start) > ageLimit) return { state: 'unknown', observedAt: last.bucket_start }
  const health = verdict(row, last)
  return { state: health === 'healthy' ? 'available' : health === 'warning' || health === 'critical' ? 'issues' : 'unknown', observedAt: last.bucket_start }
}

/**
 * A minute can have too few samples even when the 90-minute evidence is sufficient. Use that server assessment only when
 * a request was seen.
 */
function verdict(row: MonitorMatrixRow, bucket: MonitorMatrixRow['buckets'][number]) {
  return bucket.health.error_rate === 'unknown' ? row.health.error_rate : bucket.health.error_rate
}

export const WINDOW_MS = 90 * 60_000

export interface AvailabilityCell { state: Extract<StatusState, 'ok' | 'issue' | 'seen' | 'none'>; start: number; end: number }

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
  const weight = { none: 0, seen: 1, ok: 2, issue: 3 } as const
  for (const bucket of row.buckets ?? []) {
    const at = Date.parse(bucket.bucket_start)
    if (!(at >= start && at <= end) || !observed(bucket.metrics)) continue
    // The newest minute may begin exactly where the data ends: it belongs to the last cell.
    const cell = cells[Math.min(count - 1, Math.floor((at - start) / step))]
    const health = verdict(row, bucket)
    const state = health === 'healthy' ? 'ok' : health === 'warning' || health === 'critical' ? 'issue' : 'seen'
    if (weight[state] > weight[cell.state]) cell.state = state
  }
  return cells
}
