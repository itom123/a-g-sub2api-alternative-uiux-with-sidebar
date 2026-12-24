import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import UserDashboardCharts from '../../UserDashboardCharts.vue'
import { createTrendComparison } from '@/components/charts/trendComparison'
import { currencyRate } from '@/utils/currency'
import { trendPoint } from './testHelpers'

vi.mock('vue-chartjs', () => ({ Line: { name: 'Line', props: ['data', 'options', 'plugins'], template: '<canvas />' } }))

vi.mock('vue-i18n', async () => { const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n'); return { ...actual, useI18n: () => ({ t: (key: string) => key }) } })

const capture = (name: string, propNames: string[]) => defineComponent({
  props: Object.fromEntries(propNames.map((prop) => [prop, { type: null, required: false }])) as Record<string, unknown>,
  setup(props) {
    return () => h('div', { 'data-testid': name, 'data-props': JSON.stringify(props) })
  },
})
/** Three days, handed over out of order. */
const trend = [
  trendPoint({ date: '2026-10-03', actual_cost: 3, input_tokens: 30, output_tokens: 3, cache_read_tokens: 60, cache_creation_tokens: 0 }),
  trendPoint({ date: '2026-10-01', actual_cost: 1.5, input_tokens: 10, output_tokens: 1, cache_read_tokens: 0, cache_creation_tokens: 10 }),
  trendPoint({ date: '2026-10-02', actual_cost: 2, input_tokens: 20, output_tokens: 2, cache_read_tokens: 20, cache_creation_tokens: 0 }),
]
const rate = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
function render(view: 'spend' | 'tokens', over: Record<string, unknown> = {}) {
  return mount(UserDashboardCharts, {
    props: { view, loading: false, trend, ...over },
    global: { stubs: { LoadingSpinner: true, TokenUsageTrend: capture('token-trend', ['trendData', 'labels', 'loading', 'embedded', 'comparison']) } },
  })
}
type Charts = ReturnType<typeof render>
const line = (w: Charts) => w.findComponent({ name: 'Line' })
const press = (w: Charts, key: string) => w.get('[data-testid="account-insights-charts"]').trigger('keydown', { key })

enableAutoUnmount(afterEach)
beforeEach(() => { currencyRate.value = null })
afterEach(() => { currencyRate.value = null })

describe('UserDashboardCharts', () => {
  it('asks one question a view: spend from the actual cost, tokens from the four token types', () => {
    const spend = render('spend')
    expect(spend.text()).toContain('accountInsights.charts.spendTrend')
    expect(spend.find('[data-testid="account-token-trend"]').exists()).toBe(false)
    // What was paid, in date order; never the standard price.
    expect((line(spend).props('data') as any).labels).toEqual(['2026-10-01', '2026-10-02', '2026-10-03'])
    expect((line(spend).props('data') as any).datasets.map((set: any) => set.data)).toEqual([[1.5, 2, 3]])

    const tokens = render('tokens')
    expect(tokens.find('[data-testid="account-spending-trend"]').exists()).toBe(false)
    const passed = JSON.parse(tokens.get('[data-testid="token-trend"]').attributes('data-props')!)
    expect(passed).toMatchObject({ embedded: true, loading: false, labels: ['2026-10-01', '2026-10-02', '2026-10-03'] })
    expect(passed.trendData.map((point: { date: string }) => point.date)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03'])
    // Both plots keep the same gutter, so a day stands at the same place in each.
    expect(passed.comparison.layout.gutter).toBe(56)
  })

  it('does not say the range total again: it is the figure above the chart', async () => {
    currencyRate.value = rate
    const spend = render('spend')
    expect(spend.get('[data-testid="account-spending-trend"]').text()).not.toMatch(/[¥$]/)
  })

  it('gives each token type the ink and the dash of its line, so none is told apart by colour alone', () => {
    const swatches = render('tokens').findAll('[data-testid="account-trend-readout"] [data-series-key] path')
    expect(swatches).toHaveLength(4)
    const strokes = swatches.map((path) => (path.element as SVGElement).style.stroke || path.attributes('style'))
    expect(new Set(strokes).size).toBe(4)
    expect(new Set(swatches.map((path) => path.attributes('stroke-dasharray') ?? '')).size).toBe(4)
  })

  it('uses USD fallback formatting when currency is unavailable', async () => {
    const spend = render('spend', { trend: [trendPoint({ date: '2026-10-01', actual_cost: 1.2345 })] })
    await press(spend, 'Home')
    expect(spend.get('[data-testid="account-spending-trend"]').text()).toContain('$1.2345')
  })

  it('keeps cost data in USD and formats it exactly once in reactive currency options', async () => {
    currencyRate.value = rate
    const wrapper = render('spend')
    const options = line(wrapper).props('options') as any
    expect(options.plugins.tooltip.callbacks.label({ dataset: { label: 'Actual' }, raw: 1.5 })).toBe('Actual: ¥10.50')
    // No axis title: the currency rides on each tick.
    expect(options.scales.y.title).toBeUndefined()
    expect(options.scales.y.ticks.callback(1.5)).toBe('¥10.5')
    currencyRate.value = null
    await wrapper.vm.$nextTick()
    expect((line(wrapper).props('data') as any).datasets[0].data).toEqual([1.5, 2, 3])
    expect((line(wrapper).props('options') as any).scales.y.ticks.callback(1.5)).toBe('$1.5')
    expect((line(wrapper).props('options') as any).scales.y.ticks.callback(2000)).toBe('$2.0K')
  })

  it('walks the days with the keyboard and reads out the one that is picked', async () => {
    const spend = render('spend')
    const picked = () => spend.findAll('.account-trend-pick').map((side) => side.text())
    expect(picked()).toEqual(['', ''])
    await press(spend, 'Home')
    expect(picked()).toEqual(['2026-10-01', '$1.5000'])
    await press(spend, 'ArrowRight')
    expect(picked()).toEqual(['2026-10-02', '$2.0000'])
    await press(spend, 'End')
    await press(spend, 'ArrowRight')
    expect(picked()).toEqual(['2026-10-03', '$3.0000'])
    expect(spend.get('[aria-live="polite"]').text()).toContain('2026-10-03: accountInsights.charts.actual $3.0000')
    await press(spend, 'Escape')
    expect(picked()).toEqual(['', ''])
    expect(spend.get('[aria-live="polite"]').text()).toBe('')
  })

  it('marks a day picked on one chart on the other, and only the chart it was picked on reads it out', async () => {
    const page = mount(defineComponent({
      components: { UserDashboardCharts },
      setup() {
        const day = ref<number | null>(null)
        return { day, trend, pair: createTrendComparison((index) => { day.value = index }) }
      },
      template: '<UserDashboardCharts view="spend" :loading="false" :trend="trend" :pair="pair" v-model:selected="day" /><UserDashboardCharts view="tokens" :loading="false" :trend="trend" :pair="pair" v-model:selected="day" />',
    }), { global: { stubs: { LoadingSpinner: true, TokenUsageTrend: capture('token-trend', ['trendData', 'labels', 'loading', 'embedded', 'comparison']) } } })
    const [spend, tokens] = page.findAll('[data-testid="account-insights-charts"]')
    await spend!.trigger('keydown', { key: 'Home' })
    expect(spend!.text()).toContain('2026-10-01')
    expect(tokens!.get('[data-testid="account-trend-readout"]').text()).toContain('2026-10-01')
    expect([spend, tokens].map((chart) => chart!.get('[aria-live="polite"]').text() !== '')).toEqual([true, false])
    await tokens!.trigger('keydown', { key: 'End' })
    expect(spend!.findAll('.account-trend-pick').map((side) => side.text())).toEqual(['2026-10-03', '$3.0000'])
    expect([spend, tokens].map((chart) => chart!.get('[aria-live="polite"]').text() !== '')).toEqual([false, true])
    await tokens!.trigger('keydown', { key: 'Escape' })
    expect(spend!.text()).not.toContain('2026-10-03')
  })

  it('reads the range in the key, or the picked day, and switches a token type off', async () => {
    const tokens = render('tokens')
    const key = tokens.get('[data-testid="account-trend-readout"]')
    const value = (series: string) => key.get(`[data-series="${series}"] .ag-chart-key-value`).text()
    expect(key.text()).toContain('admin.dashboard.tokenTrend.range')
    expect([value('input_tokens'), value('cache_read_tokens')]).toEqual(['60', '80'])
    await press(tokens, 'Home')
    expect(key.text()).toContain('2026-10-01')
    expect([value('input_tokens'), value('cache_read_tokens')]).toEqual(['10', '0'])
    await press(tokens, 'Escape')
    expect(key.text()).toContain('admin.dashboard.tokenTrend.range')
    const boxes = key.findAll('[role="checkbox"]')
    expect(boxes.map((box) => box.attributes('aria-checked'))).toEqual(['true', 'true', 'true', 'true'])
    await boxes[0]!.trigger('click')
    expect(key.findAll('[role="checkbox"]').map((box) => box.attributes('aria-checked'))).toEqual(['false', 'true', 'true', 'true'])
  })

  it('keeps every day\'s figures behind a fold', async () => {
    const table = render('tokens').get('[data-testid="account-trend-table"]')
    const fold = table.get('button[data-fold]')
    expect(fold.attributes('aria-expanded')).toBe('false')
    await fold.trigger('click')
    expect(fold.attributes('aria-expanded')).toBe('true')
    for (const text of ['2026-10-01', '2026-10-02', '2026-10-03', '$1.5000', '60']) expect(table.text()).toContain(text)
    expect(render('tokens', { trend: [] }).find('[data-testid="account-trend-table"]').exists()).toBe(false)
  })

  it('renders loading and empty states without chart data', async () => {
    const wrapper = render('spend', { loading: true, trend: [] })
    expect(wrapper.findComponent({ name: 'LoadingSpinner' }).exists()).toBe(true)
    await wrapper.setProps({ loading: false })
    expect(wrapper.text()).toContain('accountInsights.charts.noData')
  })
})
