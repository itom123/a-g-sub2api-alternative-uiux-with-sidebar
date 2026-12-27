import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { EngagementOverview } from '@/api/admin/engagement'
import EngagementOverviewCharts from '../EngagementOverviewCharts.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, values?: { count?: string | number }) => key === 'engagement.people' ? `${values?.count} people` : key }),
}))
vi.mock('vue-chartjs', async () => {
  const { defineComponent } = await import('vue')
  return { Line: defineComponent({ name: 'ChartPlotStub', props: ['data', 'options'], template: '<div data-test="plot" />' }) }
})
const overview = {
  customers: [
    { condition: 'steady', profile: { segment: 'settled', value_class: 'A', value_share: 0.75 }, forecast: { topup_cdf: Array.from({ length: 30 }, (_, day) => (day + 1) / 30), topups_7d: 0.3, topups_30d: 1.4, spend_30d: { mean: 30 } } },
    { condition: 'cooling', profile: { segment: 'recall', value_class: 'B', value_share: 0.25 }, forecast: { topup_cdf: Array(30).fill(0.2), topups_7d: 0.1, topups_30d: 0.6, spend_30d: { mean: 10 } } },
  ],
  summary: { active_7d: 1, expected_active_7d: 1.8 },
} as EngagementOverview

describe('EngagementOverviewCharts', () => {
  it('changes the horizon while keeping the figure and cumulative curve in agreement', async () => {
    const wrapper = mount(EngagementOverviewCharts, { props: { overview } })
    expect(wrapper.get('[data-testid="engagement-curve-total"]').text()).toBe('1.2 people')
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).props('data').labels).toHaveLength(30)
    await wrapper.get('[data-testid="engagement-horizon-7"]').trigger('click')
    expect(wrapper.get('[data-testid="engagement-horizon-7"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="engagement-horizon-30"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).props('data').datasets[0].data).toHaveLength(7)
    expect(wrapper.get('[data-testid="engagement-curve-total"]').text()).toBe('0.4 people')
    // Beside the customers, their payments: repeats count, over the same days.
    expect(wrapper.findAll('[data-testid="engagement-forecast-chart"] dd')[1]!.text()).toBe('engagement.overview.times')
    // The axis names its first and its last day, at either horizon, and a point is read with its unit.
    const plot = wrapper.findComponent({ name: 'ChartPlotStub' })
    const days = () => { const axis = { ticks: [] as Array<{ value: number }> }; plot.props('options').scales.x.afterBuildTicks(axis); return axis.ticks.map((tick) => tick.value) }
    expect(days()).toEqual([0, 2, 4, 6])
    expect(plot.props('options').plugins.tooltip.callbacks.label({ parsed: { y: 1.489 } })).toBe('engagement.overview.expectedCustomers: 1.5 people')
    await wrapper.get('[data-testid="engagement-horizon-30"]').trigger('click')
    expect([days()[0], days().at(-1)]).toEqual([0, 29])
    // Every state remains visible, including states with zero customers.
    const states = wrapper.findAll('[data-testid="engagement-distribution"] li')
    expect(states.map((state) => state.get('strong').text())).toEqual(['0', '1', '0', '1', '0', '0', '0'])
    wrapper.unmount()
  })

  it('says who brings the spend, and who the customers are', () => {
    const wrapper = mount(EngagementOverviewCharts, { props: { overview } })
    const share = wrapper.get('[data-testid="engagement-concentration"]')
    expect(share.findComponent({ name: 'ChartPlotStub' }).props('data').datasets[0].data).toEqual([75, 100])
    expect(share.findAll('dd').map((dd) => dd.text())).toEqual(['1 people', '75%'])
    const groups = wrapper.get('[data-testid="engagement-segments"]')
    expect(groups.findAll('li strong').map((count) => count.text())).toEqual(['0', '1', '1', '0', '0', '0', '0'])
    expect(groups.findAll('dd').map((dd) => dd.text())).toEqual(['1 people', '0 people'])
    wrapper.unmount()
  })

  it('shows an explicit empty state instead of a zero forecast chart', () => {
    const wrapper = mount(EngagementOverviewCharts, {
      props: { overview: { ...overview, customers: [] } },
    })
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).exists()).toBe(false)
    expect(wrapper.text()).toContain('engagement.overview.noForecast')
    const bars = wrapper.findAll('[data-testid="engagement-distribution"] .ag-meter-fill')
    expect(bars).toHaveLength(7)
    expect(bars.every((bar) => bar.attributes('style') === 'width: 0%;')).toBe(true)
    wrapper.unmount()
  })
})
