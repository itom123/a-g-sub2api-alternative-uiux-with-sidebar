import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import TokenUsageTrend from '../TokenUsageTrend.vue'

const messages: Record<string, string> = {
  'admin.dashboard.tokenUsageTrend': 'Token Usage Trend',
  'admin.dashboard.tokenUsageTrendHint': 'All token series share one scale',
  'admin.dashboard.cacheReadAxis': 'Cache read tokens',
  'admin.dashboard.promptTokensAxis': 'Input / output tokens',
  'admin.dashboard.hitRateAxis': 'Hit rate',
  'admin.dashboard.noDataAvailable': 'No data available',
  'admin.dashboard.tokenTrend.summary': 'Cache Hit Rate: {rate} · {total} in total',
  'usage.cacheHitRate': 'Cache Hit Rate:',
}

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name])),
    }),
  }
})

vi.mock('vue-chartjs', () => ({
  Line: {
    name: 'Line',
    props: ['data', 'options'],
    template: '<div class="chart-data">{{ JSON.stringify(data) }}</div>',
  },
}))

/** The key's foot: what the plotted tokens add up to. */
const foot = (wrapper: ReturnType<typeof mount>) => wrapper.get('.ag-chart-key-foot').text()

describe('TokenUsageTrend', () => {
  it('keeps the shared-chart card by default and supports a cardless embedded mode', async () => {
    const wrapper = mount(TokenUsageTrend, { props: { trendData: [] } })
    expect(wrapper.find('section.card.ag-plot-room h3').text()).toBe('Token Usage Trend')
    await wrapper.setProps({ embedded: true })
    expect(wrapper.find('.card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Token Usage Trend')
    expect(wrapper.find('.account-token-embedded').exists()).toBe(true)
  })
  it('only applies aligned scales and an external legend when comparison is requested', async () => {
    const wrapper = mount(TokenUsageTrend, { props: { trendData: [{ date: '2026-11-01', requests: 1, input_tokens: 10, output_tokens: 1, cache_creation_tokens: 0, cache_read_tokens: 0, cost: 1, actual_cost: 1 }] } })
    const line = wrapper.findComponent({ name: 'Line' })
    // No key on the canvas: the series are the separate array above the plot, each a square checkbox with its value.
    expect((line.props('options') as any).plugins.legend.display).toBe(false)
    expect(wrapper.findAll('[data-testid="chart-key"] [role="checkbox"]')).toHaveLength(4)
    expect(wrapper.get('[data-testid="token-trend-focus"]').text()).toBe('admin.dashboard.tokenTrend.range')
    await wrapper.setProps({ comparison: { layout: { labels: ['2026-11-01'], tickIndices: [0], gutter: 80, maximum: 100 }, plugins: [] } })
    // A compared chart is drawn inside another card, without the title and the key of this one.
    const options = wrapper.findComponent({ name: 'Line' }).props('options') as any
    expect(options.plugins.legend.display).toBe(false)
    expect(wrapper.find('[data-testid="chart-key"]').exists()).toBe(false)
    expect(options.scales.y.max).toBe(100)
    const axis = { width: 0 }; options.scales.y.afterFit(axis); expect(axis.width).toBe(80)
    expect(wrapper.find('h3').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps missing comparison token samples as visible gaps rather than fabricated zeros', () => {
    const wrapper = mount(TokenUsageTrend, { props: {
      trendData: [{ date: '2026-11-01', requests: 1, input_tokens: null, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, cost: 0, actual_cost: 0 }] as any,
      comparison: { layout: { labels: ['2026-11-01'], tickIndices: [0], gutter: 80, maximum: 1 }, plugins: [] },
    } })
    const data = wrapper.findComponent({ name: 'Line' }).props('data') as any
    expect(data.datasets[0].data).toEqual([null])
    expect(data.datasets[0].spanGaps).toBe(false)
    expect(data.datasets[1].data).toEqual([0])
    wrapper.unmount()
  })

  it('calculates cache hit rate against all prompt tokens', () => {
    const wrapper = mount(TokenUsageTrend, {
      props: {
        trendData: [
          {
            date: '2026-05-08',
            requests: 1,
            input_tokens: 500,
            output_tokens: 100,
            cache_creation_tokens: 0,
            cache_read_tokens: 1500,
            cost: 0.01,
            actual_cost: 0.005,
          },
        ],
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    // Hit rate = 1500 / (500 + 1500 + 0) * 100 = 75%
    expect(foot(wrapper)).toContain('Cache Hit Rate: 75.0%')
  })

  it('leaves the hit rate open when no prompt token was sent', () => {
    const wrapper = mount(TokenUsageTrend, {
      props: {
        trendData: [
          {
            date: '2026-05-08',
            requests: 0,
            input_tokens: 0,
            output_tokens: 0,
            cache_creation_tokens: 0,
            cache_read_tokens: 0,
            cost: 0,
            actual_cost: 0,
          },
        ],
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(foot(wrapper)).toContain('Cache Hit Rate: —')
    expect(foot(wrapper)).not.toMatch(/NaN|%/)
  })

  it('includes cache_creation_tokens in denominator for Anthropic models', () => {
    const wrapper = mount(TokenUsageTrend, {
      props: {
        trendData: [
          {
            date: '2026-05-08',
            requests: 1,
            input_tokens: 200,
            output_tokens: 50,
            cache_creation_tokens: 300,
            cache_read_tokens: 500,
            cost: 0.02,
            actual_cost: 0.01,
          },
        ],
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    // Hit rate = 500 / (200 + 500 + 300) * 100 = 50%
    expect(foot(wrapper)).toContain('Cache Hit Rate: 50.0%')
  })

  it('leaves the total to the page where it stands above the chart, and says what a time cost at the pointer only', async () => {
    const wrapper = mount(TokenUsageTrend, { props: { trendData: [{ date: '2026-05-08', requests: 1, input_tokens: 200, output_tokens: 50, cache_creation_tokens: 300, cache_read_tokens: 500, cost: 0.02, actual_cost: 0.01, total_tokens: 1050 }] } })
    expect(foot(wrapper)).toBe('Cache Hit Rate: 50.0% · 1.05K in total')
    await wrapper.setProps({ totalAbove: true })
    expect(foot(wrapper)).toBe('Cache Hit Rate: 50.0%')
    const { label, footer } = (wrapper.findComponent({ name: 'Line' }).props('options') as any).plugins.tooltip.callbacks
    expect(label({ dataIndex: 0 })).toContain('0.0100')
    expect(footer([{ dataIndex: 0 }])).toContain('0.0200')
    // One under the other: both names start and both figures end on the same edge.
    expect(label({ dataIndex: 0 })).toHaveLength(footer([{ dataIndex: 0 }]).length)
    expect(footer([])).toBe('')
  })

  it('stands one time alone in the middle of the plot', async () => {
    const day = (date: string) => ({ date, requests: 1, input_tokens: 1, output_tokens: 1, cache_creation_tokens: 0, cache_read_tokens: 0, cost: 0, actual_cost: 0, total_tokens: 2 })
    const wrapper = mount(TokenUsageTrend, { props: { trendData: [day('2026-05-08')] } })
    const offset = () => (wrapper.findComponent({ name: 'Line' }).props('options') as any).scales.x.offset
    expect(offset()).toBe(true)
    await wrapper.setProps({ trendData: [day('2026-05-08'), day('2026-05-09')] })
    expect(offset()).toBe(false)
  })

  it('plots all four token series against one zero-based left axis with an optional title', async () => {
    const wrapper = mount(TokenUsageTrend, {
      props: {
        trendData: [
          {
            date: '2026-05-08',
            requests: 1,
            input_tokens: 200,
            output_tokens: 50,
            cache_creation_tokens: 300,
            cache_read_tokens: 5000,
            cost: 0.02,
            actual_cost: 0.01,
          },
        ],
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    const chartData = JSON.parse(wrapper.find('.chart-data').text())
    expect(chartData.datasets).toHaveLength(4)
    expect(chartData.datasets.every((ds: any) => ds.yAxisID === 'y')).toBe(true)
    expect(chartData.datasets.map((ds: any) => ds.label)).toEqual(['Input', 'Output', 'Cache Creation', 'Cache Read'])
    const line = wrapper.findComponent({ name: 'Line' })
    const options = line.props('options') as any
    expect(Object.keys(options.scales)).toEqual(['x', 'y'])
    expect(options.scales.y.position).toBe('left')
    expect(options.scales.y.beginAtZero).toBe(true)
    expect(options.scales.y.title.display).toBe(true)

    await wrapper.setProps({ hideYAxisTitle: true })
    const hiddenTitleOptions = line.props('options') as any
    expect(hiddenTitleOptions.scales.y.title.display).toBe(false)
    expect(hiddenTitleOptions.scales.y.ticks.callback(10_000_000)).toBe('10.00M')
  })

  it('uses shared dashboard labels when provided', () => {
    const wrapper = mount(TokenUsageTrend, {
      props: {
        labels: ['2026-05-07', '2026-05-08'],
        trendData: [
          {
            date: '2026-05-08',
            requests: 1,
            input_tokens: 200,
            output_tokens: 50,
            cache_creation_tokens: 0,
            cache_read_tokens: 500,
            cost: 0.02,
            actual_cost: 0.01,
          },
        ],
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    const chartData = JSON.parse(wrapper.find('.chart-data').text())
    expect(chartData.labels).toEqual(['2026-05-07', '2026-05-08'])
  })

  it('lists the token mix beside the plot and follows the bucket hovered in its time group', async () => {
    const host = document.createElement('div')
    host.dataset.agTimeGroup = 'token-spec'
    document.body.appendChild(host)
    const point = (date: string, input: number, output: number, creation: number, read: number) => ({ date, requests: 1, input_tokens: input, output_tokens: output, cache_creation_tokens: creation, cache_read_tokens: read, cost: 0, actual_cost: 0 })
    const wrapper = mount(TokenUsageTrend, {
      attachTo: host,
      props: { hideYAxisTitle: true, trendData: [point('2026-05-07', 300, 100, 0, 100), point('2026-05-08', 100, 100, 100, 200)] },
      global: { stubs: { LoadingSpinner: true } },
    })
    await wrapper.vm.$nextTick()
    // The plot and its key are halves.
    const halves = wrapper.get('.ag-plot-room > .ag-rooms').element as HTMLElement
    expect([halves.style.getPropertyValue('--ag-rooms'), halves.children.length]).toEqual(['2', 2])
    expect((wrapper.findComponent({ name: 'Line' }).props('options') as any).plugins.legend.display).toBe(false)
    const rows = () => wrapper.findAll('[data-testid="dashboard-token-trend-list"] li').map(row =>
      ['.ag-chart-key-name > span', '.ag-chart-key-value', '.ag-chart-key-share'].map(selector => row.get(selector).text()).join(' '))
    // Range totals: input 400, output 200, cache creation 100, cache read 300 of 1,000.
    expect(rows()).toEqual([
      'admin.dashboard.tokenTrend.input 400 40.0%',
      'admin.dashboard.tokenTrend.output 200 20.0%',
      'admin.dashboard.tokenTrend.cacheCreation 100 10.0%',
      'admin.dashboard.tokenTrend.cacheRead 300 30.0%',
    ])
    expect(wrapper.get('[data-testid="token-trend-focus"]').text()).toBe('admin.dashboard.tokenTrend.range')
    // A hover anywhere in the group switches the list to that bucket.
    const { installChartTheme } = await import('@/utils/chartTheme')
    const register = vi.spyOn((await import('chart.js')).Chart, 'register')
    vi.spyOn(MutationObserver.prototype, 'observe').mockReturnValue(undefined)
    installChartTheme()
    const plugin = register.mock.calls.flat().find((p: any) => p?.id === 'ag-time-link') as any
    const canvas = document.createElement('canvas')
    host.appendChild(canvas)
    const chart = { canvas, config: { type: 'line', options: {} }, data: { labels: ['2026-05-07', '2026-05-08'], datasets: [] }, scales: { x: { getValueForPixel: () => 1 } }, setActiveElements: vi.fn(), draw: vi.fn(), isDatasetVisible: () => true }
    plugin.afterInit(chart)
    plugin.afterEvent(chart, { event: { type: 'mousemove', x: 10, y: 10 }, inChartArea: true })
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="token-trend-focus"]').text()).toBe('05-08')
    expect(rows()[3]).toBe('admin.dashboard.tokenTrend.cacheRead 200 40.0%')
    plugin.afterEvent(chart, { event: { type: 'mouseout', x: 0, y: 0 }, inChartArea: false })
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="token-trend-focus"]').text()).toBe('admin.dashboard.tokenTrend.range')
    plugin.afterDestroy(chart)
    wrapper.unmount()
    host.remove()
  })
})
