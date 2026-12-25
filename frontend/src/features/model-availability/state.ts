import type { MonitorCoverage, MonitorMetric } from '@/api/channelMonitorV2'

export function observed(metric: MonitorMetric) {
  return metric.has_observation === true || metric.request_count > 0 || metric.success_requests > 0 || metric.error_requests > 0
}
/** Whether the data is too old, or its reading failed, to speak for the present. */
export function outdated(coverage: MonitorCoverage, now: number, failed = false): boolean {
  const through = Date.parse(coverage.data_through)
  const ageLimit = Math.max(900, coverage.bucket_seconds * 3) * 1000
  return failed || !Number.isFinite(through) || through <= 0 || through - now > 300_000 || now - through > ageLimit || coverage.aggregation_lag_seconds > 900
}
