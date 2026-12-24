import { describe, expect, it } from 'vitest'
import type { OpsDashboardOverview } from '@/api/admin/ops'
import { formatRate, limitGauge, slaGauge, speedProblems, systemReadings, toneMark } from '../opsReadings'

const t = (key: string) => key
const percent = (value: number) => `${value}%`

describe('ops gauges', () => {
  it('puts the target on the scale with the reading, and turns critical the moment SLA is below it', () => {
    expect(slaGauge(99.5, 99.5)).toMatchObject({ tone: 'warn', ticks: [50], span: '99% – 100%', limit: '99.5%' })
    expect(slaGauge(99.49, 99.5).tone).toBe('crit')
    expect(slaGauge(99.61, 99.5).tone).toBe('good')
    // Far below: the scale opens until both fit.
    expect(slaGauge(42, 99.5).span).toBe('0% – 100%')
  })

  it('keeps the limit in the middle until the reading outgrows twice the limit', () => {
    expect(limitGauge(4, 5, percent)).toMatchObject({ tone: 'warn', value: 40, ticks: [50] })
    expect(limitGauge(5, 5, percent).tone).toBe('crit')
    const far = limitGauge(12.4, 5, percent)
    expect(far.ticks).toEqual([25])
    expect(far.value).toBe(62)
  })

  it('never judges what has no limit or no reading', () => {
    expect(limitGauge(80, null, percent)).toMatchObject({ tone: 'neutral', ticks: [], limit: '—' })
    expect(limitGauge(null, 5, percent)).toMatchObject({ tone: 'unknown', text: '—', value: 0 })
    expect(slaGauge(null, null)).toMatchObject({ tone: 'unknown', text: '—', limit: '—' })
    expect(formatRate(undefined)).toBe('—')
    expect(formatRate(0)).toBe('0.0')
  })
})

describe('ops system readings', () => {
  const overview = (metrics: Record<string, unknown>) => ({ system_metrics: metrics } as unknown as OpsDashboardOverview)
  const cpu = (value: number) => systemReadings(overview({ cpu_usage_percent: value }), t)[0]!

  it('names both lines while a reading is within them, and past one names that one with its state', () => {
    expect(cpu(40)).toMatchObject({ tone: 'good', state: undefined, note: 'common.warning 80% · common.critical 95%' })
    expect(cpu(80)).toMatchObject({ tone: 'warn', state: 'common.warning', note: '80%' })
    expect(cpu(95)).toMatchObject({ tone: 'crit', state: 'common.critical', note: '95%' })
  })

  it('shows missing metrics as dashes, not as zero or healthy', () => {
    const readings = systemReadings(null, t)
    expect(readings.map((reading) => reading.value)).toEqual(['—', '—', '—', '—', '—', '—'])
    expect(new Set(readings.map((reading) => reading.tone))).toEqual(new Set(['unknown']))
    // The dash is said once: nothing under it repeats it.
    expect(new Set(readings.map((reading) => reading.note))).toEqual(new Set(['']))
  })
})

describe('what a tab says about the readings behind it', () => {
  it('counts what is past a line and takes the worst tone, and stays silent when all is well', () => {
    expect(toneMark(['good', 'neutral', 'unknown'])).toBeUndefined()
    expect(toneMark(['good', 'warn'])).toEqual({ tone: 'warn', text: '1' })
    expect(toneMark(['warn', 'crit', 'good', 'warn'])).toEqual({ tone: 'crit', text: '3' })
  })

  it('counts a slow first token and a slow gateway as speed problems', () => {
    expect(speedProblems({ ttft: { p90_ms: 5000 }, gateway_overhead: { p90_ms: 300 } } as OpsDashboardOverview)).toBe(0)
    expect(speedProblems({ ttft: { p90_ms: 5001 }, gateway_overhead: { p90_ms: 301 } } as OpsDashboardOverview)).toBe(2)
  })
})
