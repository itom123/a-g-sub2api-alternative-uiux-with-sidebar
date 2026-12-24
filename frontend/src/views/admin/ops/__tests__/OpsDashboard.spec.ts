import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import OpsDashboard from '../OpsDashboard.vue'
import OpsDashboardHeader from '../components/OpsDashboardHeader.vue'
import OpsRequestDetailsModal from '../components/OpsRequestDetailsModal.vue'
import OpsThroughputTrendChart from '../components/OpsThroughputTrendChart.vue'

const { api, showError, route } = vi.hoisted(() => ({
  api: Object.fromEntries([
    'getAdvancedSettings', 'getMetricThresholds', 'getDashboardSnapshotV2', 'getDashboardOverview', 'getThroughputTrend',
    'getLatencyHistogram', 'getErrorTrend', 'getErrorDistribution',
  ].map((name) => [name, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>,
  showError: vi.fn(),
  route: { path: '/admin/ops', query: {} as Record<string, string> },
}))
vi.mock('@/api/admin/ops', () => ({ opsAPI: api, default: api }))
vi.mock('@/stores', () => ({
  useAppStore: () => ({ showError }),
  useAdminSettingsStore: () => ({ opsMonitoringEnabled: true, opsQueryModeDefault: 'auto', fetch: vi.fn() }),
}))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))

async function open() {
  const wrapper = shallowMount(OpsDashboard, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' } } } })
  await flushPromises()
  return wrapper
}

describe('the operations page', () => {
  beforeEach(() => {
    route.query = {}
    showError.mockReset()
    Object.values(api).forEach((call) => call.mockReset().mockResolvedValue(null))
    api.getAdvancedSettings.mockResolvedValue({ display_alert_events: true, display_openai_token_stats: false, auto_refresh_enabled: false, auto_refresh_interval_seconds: 30 })
    api.getDashboardSnapshotV2.mockResolvedValue({ overview: {}, throughput_trend: { points: [] }, error_trend: { points: [] } })
  })

  it('hands a custom range to the request list and reads the page again for every new one', async () => {
    const wrapper = await open()
    const header = wrapper.getComponent(OpsDashboardHeader)
    const choose = async (start: string, end: string) => {
      header.vm.$emit('update:customTimeRange', start, end)
      header.vm.$emit('update:timeRange', 'custom')
      await flushPromises()
    }
    await choose('2026-12-20T08:00:00.000Z', '2026-12-22T08:00:00.000Z')
    expect(api.getDashboardSnapshotV2).toHaveBeenCalledTimes(2)
    expect(wrapper.getComponent(OpsRequestDetailsModal).props()).toMatchObject({ timeRange: 'custom', customStartTime: '2026-12-20T08:00:00.000Z', customEndTime: '2026-12-22T08:00:00.000Z' })
    // Two days: the charts name their times with the day.
    expect(wrapper.getComponent(OpsThroughputTrendChart).props('timeRange')).toBe('2880m')

    // The word stays "custom"; the range is another one.
    await choose('2026-12-20T08:00:00.000Z', '2026-12-20T09:00:00.000Z')
    expect(api.getDashboardSnapshotV2).toHaveBeenCalledTimes(3)
    expect(api.getDashboardSnapshotV2.mock.lastCall![0]).toMatchObject({ start_time: '2026-12-20T08:00:00.000Z', end_time: '2026-12-20T09:00:00.000Z' })
    wrapper.unmount()
  })

  // The owner, 5 December: "keep everything vertically comparable … through reading them vertically across different diagrams".
  it('stands the two trends one above the other, each beside its own list', async () => {
    const wrapper = await open()
    const rooms = wrapper.get('[data-ag-time-group="ops-trends"]')
    expect(rooms.attributes()).toMatchObject({ 'data-stack': '', 'data-ag-time-gutter': '48', 'data-ag-time-gutter-right': '48' })
    expect(Array.from(rooms.element.children, (room) => room.tagName.toLowerCase())).toEqual([
      'ops-throughput-trend-chart-stub', 'ops-traffic-sources-stub',
      'ops-error-trend-chart-stub', 'ops-error-distribution-chart-stub',
    ])
    wrapper.unmount()
  })

  it('says the last hour, not "custom", when the address no longer knows the two ends', async () => {
    route.query = { tr: 'custom' }
    const wrapper = await open()
    expect(wrapper.getComponent(OpsDashboardHeader).props('timeRange')).toBe('1h')
    expect(api.getDashboardSnapshotV2.mock.lastCall![0]).toMatchObject({ time_range: '1h' })
    wrapper.unmount()
  })

  it('says one reason once, however many panels it reaches', async () => {
    for (const name of Object.keys(api).filter((name) => name !== 'getAdvancedSettings')) api[name].mockReset().mockRejectedValue(new Error('Network Error'))
    const wrapper = await open()
    expect(showError.mock.calls).toEqual([['Network Error']])
    expect(wrapper.find('.ops-failed').exists()).toBe(true)
    wrapper.unmount()
  })
})
