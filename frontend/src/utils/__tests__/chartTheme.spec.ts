import { afterEach, describe, expect, it, vi } from 'vitest'
import { Chart, type Plugin } from 'chart.js'
import { applyChartTheme, installChartTheme } from '../chartTheme'

afterEach(() => {
  document.documentElement.removeAttribute('style')
  vi.restoreAllMocks()
})

describe('chart theme', () => {
  it('keeps a single observed point visible without inventing a trend', () => {
    const chart = { config: { type: 'line', options: {} }, data: { datasets: [{ data: [2.5] }] } } as unknown as Chart
    applyChartTheme(chart)
    expect(chart.data.datasets[0]).toHaveProperty('pointRadius', 3)
    expect(chart.data.datasets[0].data).toEqual([2.5])
  })

  it('gives all five token series different strokes without empty point markers', () => {
    const datasets = Array.from({ length: 5 }, (_, i) => ({ label: `series-${i}`, data: [i, i + 1] }))
    const chart = { config: { type: 'line', options: {} }, data: { datasets } } as unknown as Chart
    applyChartTheme(chart)
    expect(new Set(chart.data.datasets.map(d => JSON.stringify(d.borderDash))).size).toBe(5)
    expect(chart.data.datasets.every(d => 'pointRadius' in d && d.pointRadius === 0)).toBe(true)
    expect(chart.data.datasets.map(d => d.data)).toEqual(datasets.map(d => d.data))
  })

  it('colours series by the AG palette in both themes without changing measurements or callbacks', () => {
    const callback = (value: number) => `${value}ms`
    const datasets = [{ data: [1, 2], label: 'QPS' }, { data: [3, 4], label: 'TPS' }]
    const chart = { config: { type: 'line', options: { scales: { y: { ticks: { callback } } }, plugins: { tooltip: { callbacks: { label: callback } }, legend: { display: false } } } }, data: { datasets } } as unknown as Chart
    document.documentElement.style.setProperty('--ag-ink', '#000000')
    document.documentElement.style.setProperty('--ag-paper', '#ffffff')
    applyChartTheme(chart)
    // Several series take the zone inks in fixed order; dashes stay as the second channel.
    // The 1960s Showa palette, fixed order purple, orange, teal, coral.
    expect(chart.data.datasets[0].borderColor).toBe('#6a4c93')
    expect(chart.data.datasets[1].borderColor).toBe('#f9a03f')
    expect(chart.data.datasets[1]).toHaveProperty('borderDash', [6, 4])
    expect(chart.config.options?.plugins?.legend?.labels).toMatchObject({ usePointStyle: true, pointStyle: 'line' })
    document.documentElement.style.setProperty('--ag-ink', '#ffffff')
    document.documentElement.style.setProperty('--ag-paper', '#000000')
    document.documentElement.classList.add('dark')
    applyChartTheme(chart)
    // Dark mode uses the dark steps validated against #000.
    expect(chart.data.datasets[0].borderColor).toBe('#8a6cbb')
    document.documentElement.classList.remove('dark')
    expect(chart.data.datasets.map(d => d.data)).toEqual([[1, 2], [3, 4]])
    expect(chart.config.options?.scales?.y?.ticks?.callback).toBe(callback)
    expect(chart.config.options?.plugins?.tooltip?.callbacks?.label).toBe(callback)
    expect(chart.config.options?.plugins?.legend?.display).toBe(false)
    expect(chart.config.options?.plugins?.tooltip?.bodyColor).toBe('#000000')
    const register = vi.spyOn(Chart, 'register')
    vi.spyOn(MutationObserver.prototype, 'observe').mockReturnValue(undefined)
    installChartTheme()
    const plugin = register.mock.calls[0].find(p => 'id' in p && p.id === 'ag-chart-theme') as Plugin
    const legendItems = [{ text: 'QPS', datasetIndex: 0 }, { text: 'TPS', datasetIndex: 1 }]
    Object.assign(chart, { legend: { legendItems }, ctx: { save: vi.fn(), fillRect: vi.fn(), restore: vi.fn() } })
    plugin.beforeDraw?.(chart, { cancelable: true }, {})
    expect(legendItems).toEqual([{ text: 'QPS', datasetIndex: 0, lineDash: [] }, { text: 'TPS', datasetIndex: 1, lineDash: [6, 4] }])
  })

  it('gives a single series the zone ink of its page and plain ink on core pages', () => {
    const host = document.createElement('div')
    host.dataset.zone = 'money'
    host.style.setProperty('--ag-zone', '#95015d')
    const canvas = document.createElement('canvas')
    host.appendChild(canvas)
    document.body.appendChild(host)
    const chart = { canvas, config: { type: 'bar', options: {} }, data: { datasets: [{ data: [1, 2] }] } } as unknown as Chart
    const createContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    applyChartTheme(chart)
    expect(chart.data.datasets[0].borderColor).toBe('#95015d')
    expect(chart.data.datasets[0].backgroundColor).toBe('#95015d')
    host.dataset.zone = 'core'
    applyChartTheme(chart)
    expect(chart.data.datasets[0].borderColor).toBe('#000000')
    expect(chart.data.datasets[0].backgroundColor).toBe('#000000')
    expect(createContext).not.toHaveBeenCalled()
    host.remove()
  })

  it('shares just three textures across the repeated slice patterns in an update', () => {
    const createPattern = vi.fn(() => ({}))
    const draw = vi.fn()
    const context = {
      createPattern, beginPath: draw, moveTo: draw, lineTo: draw,
      stroke: draw, fill: draw, arc: draw, fillRect: draw
    } as unknown as CanvasRenderingContext2D
    const createContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
    const datasets = [{ data: Array(64).fill(1) }, { data: Array(32).fill(2) }]
    const chart = { config: { type: 'doughnut', options: {} }, data: { datasets } } as unknown as Chart
    applyChartTheme(chart)
    const fills = chart.data.datasets.map(series => series.backgroundColor as unknown[])
    expect(fills[0][4]).toBe('#000000')
    expect(fills[1][9]).toBe(fills[0][5])
    expect(new Set(fills[0].slice(4)).size).toBe(4)
    expect(createContext).toHaveBeenCalledTimes(3)
    expect(createPattern).toHaveBeenCalledTimes(3)
  })

  it('lets a series that means a problem opt into the critical signal', () => {
    const datasets = [{ data: [1], label: 'ok' }, { data: [2], label: 'errors', agTone: 'crit' }]
    const chart = { config: { type: 'line', options: {} }, data: { datasets } } as unknown as Chart
    applyChartTheme(chart)
    expect(chart.data.datasets[1].borderColor).toBe('#b3001b')
  })

  it('leaves the strokes of a chart that encodes identity itself (agStyled) untouched but still themes its axes', () => {
    const datasets = [{ data: [1, 2], label: 'alice', agStyled: true, borderColor: '#0143bf', borderWidth: 3, borderDash: [] }]
    const chart = { config: { type: 'line', options: { scales: { y: {} } } }, data: { datasets } } as unknown as Chart
    applyChartTheme(chart)
    expect(chart.data.datasets[0]).toMatchObject({ borderColor: '#0143bf', borderWidth: 3, borderDash: [] })
    expect(chart.config.options?.scales?.y?.ticks).toMatchObject({ font: { size: 12 } })
  })

  it('keeps the grid recessive: faint lines for the value axis only', () => {
    const vertical = { config: { type: 'line', options: { scales: { x: { grid: { display: true } }, y: {} } } }, data: { datasets: [{ data: [1, 2] }] }, width: 800 } as unknown as Chart
    applyChartTheme(vertical)
    expect(vertical.config.options?.scales?.x?.grid).toMatchObject({ drawOnChartArea: false, color: '#ebebeb' })
    expect(vertical.config.options?.scales?.y?.grid).toMatchObject({ color: '#ebebeb' })
    expect(vertical.config.options?.scales?.y?.grid).not.toHaveProperty('drawOnChartArea')
    // A horizontal bar chart measures along x, so x keeps its lines and the category axis (y) drops them.
    const horizontal = { config: { type: 'bar', options: { indexAxis: 'y', scales: { x: {}, y: {} } } }, data: { datasets: [{ data: [1, 2] }] }, width: 800 } as unknown as Chart
    applyChartTheme(horizontal)
    expect(horizontal.config.options?.scales?.x?.grid).not.toHaveProperty('drawOnChartArea')
    expect(horizontal.config.options?.scales?.y?.grid).toMatchObject({ drawOnChartArea: false })
  })

  it('never draws an axis title, at any width, on either axis', () => {
    for (const width of [320, 640, 1600]) {
      const chart = { config: { type: 'line', options: { scales: { x: { title: { display: true, text: '时间' } }, y: { title: { display: true, text: 'CNY' } }, y1: { position: 'right', title: { display: true, text: '订单数' } } } } }, data: { datasets: [{ data: [1, 2] }] }, width } as unknown as Chart
      applyChartTheme(chart)
      applyChartTheme(chart)
      for (const axis of ['x', 'y', 'y1'] as const) expect(chart.config.options?.scales?.[axis]?.title).toMatchObject({ display: false })
    }
  })

  it('links charts in one time group: shared gutters, and a hover marks the same bucket in each', async () => {
    const { onTimeGroupLabel, timeGroupState } = await import('../chartTheme')
    const register = vi.spyOn(Chart, 'register')
    vi.spyOn(MutationObserver.prototype, 'observe').mockReturnValue(undefined)
    installChartTheme()
    const plugin = register.mock.calls.flat().find(p => 'id' in p && p.id === 'ag-time-link') as Plugin
    const host = document.createElement('div')
    host.dataset.agTimeGroup = 'spec-trends'
    host.dataset.agTimeGutter = '64'
    host.dataset.agTimeGutterRight = '48'
    document.body.appendChild(host)
    const make = (scales: Record<string, object>) => {
      const canvas = document.createElement('canvas')
      host.appendChild(canvas)
      const chart = {
        canvas, config: { type: 'line', options: { scales } }, data: { labels: ['10-01', '10-02', '10-03'], datasets: [{ data: [1, 2, 3] }] },
        scales: { x: { getValueForPixel: (x: number) => x / 100, getPixelForValue: (index: number) => index * 100 } },
        isDatasetVisible: () => true, setActiveElements: vi.fn(), draw: vi.fn(),
      }
      return chart as unknown as Chart & { setActiveElements: ReturnType<typeof vi.fn> }
    }
    const left = make({ x: {}, y: {} })
    const both = make({ x: {}, y: {}, y1: { position: 'right' } })
    for (const chart of [left, both]) { plugin.beforeUpdate?.(chart, { mode: 'default', cancelable: true }, {}); plugin.afterInit?.(chart, {}, {}) }
    // The gutter is the widest label the group measured, never less than the host's floor (owner, 7 December 2026:
    // `200.00M` was cut by a fixed 56px gutter).
    const fit = (chart: Chart, id: string, measured = 0) => { const axis = { width: measured, chart }; (chart.config.options?.scales?.[id] as { afterFit: (a: { width: number }) => void }).afterFit(axis); return axis.width }
    expect(fit(left, 'y')).toBe(64)
    expect(fit(both, 'y')).toBe(64)
    expect(fit(both, 'y1')).toBe(48)
    // One chart's wider labels widen the whole group, so a bucket stays at one x in every chart.
    expect(fit(left, 'y', 71)).toBe(71)
    expect(fit(both, 'y', 40)).toBe(71)
    expect(fit(left, 'y', 50)).toBe(64)
    // A chart without a right axis pads its right side by the same gutter, so both plots end at one x.
    expect(left.config.options?.layout?.padding).toMatchObject({ left: 0, right: 48 })
    expect(both.config.options?.layout?.padding).toMatchObject({ left: 0, right: 0 })
    const seen: (string | null)[] = []
    const stop = onTimeGroupLabel('spec-trends', label => seen.push(label))
    plugin.afterEvent?.(left, { event: { type: 'mousemove', x: 160, y: 10 } as never, inChartArea: true, replay: false, cancelable: false }, {})
    expect(timeGroupState()['spec-trends']).toEqual({ charts: 2, label: '10-03' })
    expect(both.setActiveElements).toHaveBeenCalledWith([{ datasetIndex: 0, index: 2 }])
    expect(left.setActiveElements).not.toHaveBeenCalled()
    plugin.afterEvent?.(left, { event: { type: 'mouseout', x: 0, y: 0 } as never, inChartArea: false, replay: false, cancelable: false }, {})
    expect(seen).toEqual(['10-03', null])
    expect(both.setActiveElements).toHaveBeenLastCalledWith([])
    stop()
    for (const chart of [left, both]) plugin.afterDestroy?.(chart, {}, {})
    expect(timeGroupState()['spec-trends']).toBeUndefined()
    host.remove()
  })
})
