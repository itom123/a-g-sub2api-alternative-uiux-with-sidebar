import { describe, expect, it, vi } from 'vitest'
import type { Chart, Scale } from 'chart.js'
import { applyCompactAxes, compactLabel, compactNumber, compactTickDays, compactTickLabels, remeasureCharts, splitDateTime } from '../chartCompactAxes'

const axisOf = (width: number, labels: unknown[], autoSkip = true) =>
  ({ chart: { width }, ticks: labels.map((label) => ({ label })), options: { ticks: { autoSkip, font: { size: 12 } } }, height: 30 }) as unknown as Scale

describe('compact chart axes', () => {
  it('writes numbers with at most three figures and no trailing zeros', () => {
    expect(compactNumber(200_000_000)).toBe('200M')
    expect(compactNumber(1200)).toBe('1.2K')
    expect(compactNumber(12_345)).toBe('12.3K')
    expect(compactNumber(999_600)).toBe('1M')
    expect(compactNumber(0.005)).toBe('0.005')
    // Neighbouring small ticks stay distinct.
    expect([0.095, 0.1, 0.105].map(compactNumber)).toEqual(['0.095', '0.1', '0.105'])
    expect(compactNumber(0)).toBe('0')
    expect(compactNumber(-1500)).toBe('-1.5K')
  })

  it('shortens the labels a page printed and keeps the unit', () => {
    expect(compactLabel('200.00M')).toBe('200M')
    expect(compactLabel('1.20K')).toBe('1.2K')
    expect(compactLabel('12,345')).toBe('12.3K')
    expect(compactLabel('¥12.50')).toBe('¥12.5')
    expect(compactLabel('12.50%')).toBe('12.5%')
    expect(compactLabel('2026-12-05')).toBe('12-05')
    expect(compactLabel('12-05')).toBe('12-05')
    expect(compactLabel('claude-sonnet-4-5-20250929')).toBe('claude-sonn…')
  })

  it('splits date-times into the hour and the day', () => {
    expect(splitDateTime('12-05 14:00')).toEqual({ time: '14:00', day: '12-05' })
    expect(splitDateTime('2026-12-05T14:00:00Z')).toEqual({ time: '14:00', day: '12-05' })
    expect(splitDateTime('12-05')).toBeNull()
  })

  it('leaves wide charts exactly as the page drew them', () => {
    const axis = axisOf(800, ['200.00M', '12-05 14:00'])
    compactTickLabels(axis)
    compactTickDays(axis)
    expect(axis.ticks.map((tick) => tick.label)).toEqual(['200.00M', '12-05 14:00'])
    expect(axis.height).toBe(30)
  })

  it('puts the day under the first drawn tick and where the day turns, and grows the axis by one line', () => {
    const axis = axisOf(390, ['12-05 00:00', '12-05 12:00', '12-06 00:00', '12-06 12:00'])
    compactTickLabels(axis)
    expect(axis.ticks.map((tick) => tick.label)).toEqual(['00:00', '12:00', '00:00', '12:00'])
    compactTickDays(axis)
    expect(axis.ticks.map((tick) => tick.label)).toEqual([['00:00', '12-05'], '12:00', ['00:00', '12-06'], '12:00'])
    expect(axis.height).toBeGreaterThan(40)
  })

  it('lowers the tick count while narrow and gives the page its own limit back when wide', () => {
    const chart = { width: 390 } as Chart
    const scale: Record<string, unknown> = { ticks: { maxTicksLimit: 8 } }
    applyCompactAxes(chart, scale, 'x')
    expect((scale.ticks as { maxTicksLimit: number }).maxTicksLimit).toBe(4)
    expect(scale.afterTickToLabelConversion).toBe(compactTickLabels)
    expect(scale.afterFit).toBe(compactTickDays)
    ;(chart as { width: number }).width = 900
    applyCompactAxes(chart, scale, 'x')
    expect((scale.ticks as { maxTicksLimit: number }).maxTicksLimit).toBe(8)
  })

  it('keeps a hook the page set itself', () => {
    const own = () => {}
    const scale: Record<string, unknown> = { afterFit: own }
    applyCompactAxes({ width: 390 } as Chart, scale, 'x')
    expect(scale.afterFit).toBe(own)
  })

  it('forgets measured label widths and lays charts out again', () => {
    const scale = { _longestTextCache: { stale: 1 }, _labelSizes: { widest: 1 } }
    const chart = { scales: { y: scale }, update: vi.fn() }
    remeasureCharts([chart as unknown as Chart])
    expect(scale._longestTextCache).toEqual({})
    expect(scale._labelSizes).toBeNull()
    expect(chart.update).toHaveBeenCalledWith('none')
  })
})
