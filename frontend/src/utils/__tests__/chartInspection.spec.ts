import type { Chart } from 'chart.js'
import { describe, expect, it, vi } from 'vitest'
import { bindChartInspection, followChartInspection } from '../chartInspection'

const create = () => {
  const canvas = document.createElement('canvas')
  const point = { tooltipPosition: () => ({ x: 20, y: 12 }) }
  const chart = {
    canvas,
    data: { labels: ['a', 'b', 'c'], datasets: [{ data: [1, 0, 3] }, { data: [4, 5, 6] }] },
    isDatasetVisible: (index: number) => index === 0,
    getDataVisibility: () => true,
    getDatasetMeta: () => ({ data: [point, point, point] }),
    getActiveElements: () => [],
    setActiveElements: vi.fn(),
    tooltip: { setActiveElements: vi.fn() },
    draw: vi.fn(),
  } as unknown as Chart
  function press(key: string, options?: KeyboardEventInit) {
    return canvas.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...options }))
  }
  return { canvas, chart, press }
}

describe('chart inspection', () => {
  it('uses the same point for tooltip, key and linked plots, including a real zero', () => {
    const { canvas, chart, press } = create()
    const key = vi.fn()
    const linked = vi.fn()
    followChartInspection(chart, key)
    const release = bindChartInspection(chart, 'Move', linked)!
    expect(canvas.tabIndex).toBe(0)
    expect(press('ArrowRight')).toBe(false)
    expect(linked).toHaveBeenLastCalledWith(0)
    press('ArrowRight')
    expect(chart.setActiveElements).toHaveBeenLastCalledWith([{ datasetIndex: 0, index: 1 }])
    expect(chart.tooltip!.setActiveElements).toHaveBeenLastCalledWith([{ datasetIndex: 0, index: 1 }], { x: 20, y: 12 })
    expect(key).toHaveBeenLastCalledWith(1)
    expect(press('Escape')).toBe(false)
    expect(press('Escape')).toBe(true)
    expect(chart.setActiveElements).toHaveBeenLastCalledWith([])
    press('ArrowLeft')
    expect(key).toHaveBeenLastCalledWith(2)
    canvas.dispatchEvent(new Event('blur'))
    expect(linked).toHaveBeenLastCalledWith(null)
    expect(key.mock.calls).toEqual(linked.mock.calls)
    release()
    expect(press('End')).toBe(true)
    expect(canvas.hasAttribute('tabindex')).toBe(false)
    expect(canvas.hasAttribute('aria-description')).toBe(false)
  })

  it('leaves composition, browser shortcuts, and existing comparison navigation alone', () => {
    const { chart, canvas, press } = create()
    const select = vi.fn()
    const release = bindChartInspection(chart, 'Move', select)!
    expect(press('Escape', { isComposing: true })).toBe(true)
    expect(press('ArrowRight', { altKey: true })).toBe(true)
    expect(select).not.toHaveBeenCalled()
    release()
    const parent = document.createElement('section')
    parent.className = 'account-trends'
    parent.tabIndex = 0
    parent.append(canvas)
    expect(bindChartInspection(chart, 'Move', select)).toBeUndefined()
    expect(canvas.hasAttribute('tabindex')).toBe(false)
  })
})
