import { describe, it, expect } from 'vitest'
import type { MonitorCoverage, MonitorMatrixRow } from '@/api/channelMonitorV2'
import { availability, availabilityCells } from '../state'
const now = Date.parse('2026-12-10T18:00:00Z')
const metric = { has_observation: true, request_count: 0, success_requests: 0, error_requests: 0 } as MonitorMatrixRow['metrics']
const coverage = { data_through: '2026-12-10T17:59:00Z', aggregation_lag_seconds: 60, bucket_seconds: 60 } as MonitorCoverage
const health = (state: string) => ({ overall: 'critical', error_rate: state, minimum_sample: 50 }) as MonitorMatrixRow['health']
const row = (state = 'healthy', time = '2026-12-10T17:58:00Z'): MonitorMatrixRow => ({ model: 'model', platform: 'openai', metrics: metric, health: health('healthy'), buckets: [{ bucket_start: time, metrics: metric, health: health(state) }] })
describe('customer availability uses fresh error evidence, never aggregate latency or missing traffic', () => {
 it('supports redacted absolute counts and ignores TTFT degradation', () => expect(availability(row(), coverage, now)!.state).toBe('available'))
 it('lets newest error evidence supersede earlier successes', () => { const item = row(); item.buckets.push({ bucket_start: '2026-12-10T17:59:00Z', metrics: metric, health: health('critical') }); expect(availability(item, coverage, now)!.state).toBe('issues') })
 it('has no state for a model without a request', () => { const empty = row(); empty.buckets = []; expect(availability(empty, coverage, now)).toBeNull() })
 it('lets few requests speak for themselves', () => {
  const few = (error_rate: number) => { const item = row('unknown'); item.health = health('unknown'); item.buckets[0]!.metrics = { ...metric, error_rate }; return availability(item, coverage, now)!.state }
  expect([few(0), few(0.3), few(0.5), few(1)]).toEqual(['available', 'available', 'issues', 'issues'])
 })
 it('uses sufficient server window evidence when a recent minute has too few samples', () => expect(availability(row('unknown'), coverage, now)!.state).toBe('available'))
 it('says that a state is not from the last minutes', () => { expect(availability(row('healthy','2026-12-10T17:00:00Z'), coverage, now)).toEqual({ state: 'available', observedAt: '2026-12-10T17:00:00Z', recent: false }); expect(availability(row(), coverage, now)!.recent).toBe(true) })
 it('marks failed refresh and expired coverage stale', () => { expect(availability(row(), coverage, now, true)!.state).toBe('stale'); expect(availability(row(), coverage, now + 20*60_000)!.state).toBe('stale') })
 it('draws the last 90 minutes as equal cells that end where the data ends', () => {
  const cells = availabilityCells(row(), coverage)
  expect(cells).toHaveLength(30)
  expect(cells[29]!.end).toBe(Date.parse(coverage.data_through))
  expect(cells[0]!.start).toBe(Date.parse(coverage.data_through) - 90 * 60_000)
  expect(cells.map(cell => cell.state)).toEqual([...Array(29).fill('none'), 'ok'])
 })
 it('gives a cell the worst its minutes say, and the newest minute to the last cell', () => {
  const item = row()
  item.buckets.push({ bucket_start: '2026-12-10T17:59:00Z', metrics: metric, health: health('critical') }, { bucket_start: '2026-12-10T15:00:00Z', metrics: metric, health: health('critical') })
  const states = availabilityCells(item, coverage).map(cell => cell.state)
  expect(states[29]).toBe('issue')
  expect(states.filter(state => state === 'issue')).toHaveLength(1)
 })
 it('draws no cell without coverage', () => {
  expect(availabilityCells(row(), undefined)).toEqual([])
 })
 it('does not green-light missing or future coverage', () => { expect(availability(row(), undefined, now)).toBeNull(); expect(availability(row(), {...coverage, data_through:'2026-12-11T00:00:00Z'},now)!.state).toBe('stale') })
})
