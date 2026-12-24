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
    { condition: 'thriving', forecast: { topup_cdf: Array.from({ length: 30 }, (_, day) => (day + 1) / 30) } },
    { condition: 'cooling', forecast: { topup_cdf: Array(30).fill(0.2) } },
  ],
  summary: { active_7d: 1, expected_active: 1.8 },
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
    // The axis names its first and its last day, at either horizon, and a point is read with its unit.
    const plot = wrapper.findComponent({ name: 'ChartPlotStub' })
    const days = () => { const axis = { ticks: [] as Array<{ value: number }> }; plot.props('options').scales.x.afterBuildTicks(axis); return axis.ticks.map((tick) => tick.value) }
    expect(days()).toEqual([0, 2, 4, 6])
    expect(plot.props('options').plugins.tooltip.callbacks.label({ parsed: { y: 1.489 } })).toBe('engagement.overview.expectedCustomers: 1.5 people')
    await wrapper.get('[data-testid="engagement-horizon-30"]').trigger('click')
    expect([days()[0], days().at(-1)]).toEqual([0, 29])
    // All six states remain visible, including states with zero customers.
    const states = wrapper.findAll('[data-testid="engagement-distribution"] li')
    expect(states).toHaveLength(6)
    expect(states.map((state) => state.get('strong').text())).toEqual(['1', '0', '1', '0', '0', '0'])
    wrapper.unmount()
  })

  it('shows an explicit empty state instead of a zero forecast chart', () => {
    const wrapper = mount(EngagementOverviewCharts, {
      props: { overview: { ...overview, customers: [] } },
    })
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).exists()).toBe(false)
    expect(wrapper.text()).toContain('engagement.overview.noForecast')
    const bars = wrapper.findAll('[data-testid="engagement-distribution"] .ag-meter-fill')
    expect(bars).toHaveLength(6)
    expect(bars.every((bar) => bar.attributes('style') === 'width: 0%;')).toBe(true)
    wrapper.unmount()
  })
})
