import { describe, expect, it } from 'vitest'
import type { MonitorCoverage, MonitorMetric } from '@/api/channelMonitorV2'
import { observed, outdated } from '../state'

const now = Date.parse('2026-12-10T18:00:00Z')
const coverage = { data_through: '2026-12-10T17:59:00Z', aggregation_lag_seconds: 60, bucket_seconds: 60 } as MonitorCoverage
describe('whether monitor data may speak for the present', () => {
  it('trusts fresh data, and nothing after a failed reading', () => {
    expect(outdated(coverage, now)).toBe(false)
    expect(outdated(coverage, now, true)).toBe(true)
  })
  it('does not trust expired, future, missing or late data', () => {
    expect(outdated(coverage, now + 20 * 60_000)).toBe(true)
    expect(outdated({ ...coverage, data_through: '2026-12-11T00:00:00Z' }, now)).toBe(true)
    expect(outdated({ ...coverage, data_through: '' }, now)).toBe(true)
    expect(outdated({ ...coverage, aggregation_lag_seconds: 901 }, now)).toBe(true)
  })
  it('gives a long range the time of three of its parts', () => expect(outdated({ ...coverage, bucket_seconds: 3600 }, now + 2 * 3_600_000)).toBe(false))
  it('knows a request from its flag where the counts are kept from customers', () => {
    const none = { has_observation: false, request_count: 0, success_requests: 0, error_requests: 0 } as MonitorMetric
    expect([observed(none), observed({ ...none, has_observation: true }), observed({ ...none, error_requests: 1 })]).toEqual([false, true, true])
  })
})
