import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { EngagementOverview } from '@/api/admin/engagement'
import EngagementOverviewCharts from '../EngagementOverviewCharts.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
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
    expect(wrapper.get('[data-testid="engagement-curve-total"]').text()).toBe('1.2')
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).props('data').labels).toHaveLength(30)
    await wrapper.get('[data-testid="engagement-horizon-7"]').trigger('click')
    expect(wrapper.get('[data-testid="engagement-horizon-7"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="engagement-horizon-30"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).props('data').datasets[0].data).toHaveLength(7)
    expect(wrapper.get('[data-testid="engagement-curve-total"]').text()).toBe('0.4')
    // All six states remain visible, including states with zero customers.
    expect(wrapper.findAll('.ag-engagement-distribution > li')).toHaveLength(6)
    expect(wrapper.findAll('.ag-engagement-distribution-label strong').map((node) => node.text())).toEqual(['1', '0', '1', '0', '0', '0'])
    wrapper.unmount()
  })

  it('shows an explicit empty state instead of a zero forecast chart', () => {
    const wrapper = mount(EngagementOverviewCharts, {
      props: { overview: { ...overview, customers: [] } },
    })
    expect(wrapper.findComponent({ name: 'ChartPlotStub' }).exists()).toBe(false)
    expect(wrapper.text()).toContain('engagement.overview.noForecast')
    expect(wrapper.findAll('.ag-engagement-state-meter span').every((bar) => bar.attributes('style') === 'width: 0%;')).toBe(true)
    wrapper.unmount()
  })
})
