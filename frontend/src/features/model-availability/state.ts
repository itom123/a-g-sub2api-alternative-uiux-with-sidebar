import type { MonitorCoverage, MonitorMatrixRow, MonitorMetric } from '@/api/channelMonitorV2'

export type Availability = 'available' | 'issues' | 'unknown' | 'stale'
export function observed(metric: MonitorMetric) {
  return metric.has_observation === true || metric.request_count > 0 || metric.success_requests > 0 || metric.error_requests > 0
}
export function availability(row: MonitorMatrixRow, coverage: MonitorCoverage | undefined, now: number, failed = false): { state: Availability; observedAt: string | null } {
  if (!coverage) return { state: 'unknown', observedAt: null }
  const through = Date.parse(coverage.data_through)
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  if (failed || !Number.isFinite(through) || through <= 0 || through - now > 300_000 || now - through > ageLimit || coverage.aggregation_lag_seconds > 900) return { state: 'stale', observedAt: null }
  const last = [...(row.buckets ?? [])].filter(bucket => observed(bucket.metrics)).sort((a, b) => Date.parse(b.bucket_start) - Date.parse(a.bucket_start))[0]
  if (!last || !Number.isFinite(Date.parse(last.bucket_start))) return { state: 'unknown', observedAt: null }
  if (Date.parse(last.bucket_start) - now > 300_000) return { state: 'stale', observedAt: null }
  if (now - Date.parse(last.bucket_start) > ageLimit) return { state: 'unknown', observedAt: last.bucket_start }
  // A minute can have too few samples even when the 90-minute evidence is
  // sufficient. Use that server assessment only when a recent request exists.
  const health = last.health.error_rate === 'unknown' ? row.health.error_rate : last.health.error_rate
  return { state: health === 'healthy' ? 'available' : health === 'warning' || health === 'critical' ? 'issues' : 'unknown', observedAt: last.bucket_start }
}
