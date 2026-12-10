import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ChannelMonitorView from '../ChannelMonitorView.vue'

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(), getDimensions: vi.fn(), getMatrix: vi.fn(), getErrors: vi.fn(),
  legacyList: vi.fn(), v1Mode: vi.fn(), v2Mode: vi.fn(),
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/features/channel-monitor-v2/MonitorTrendChart.vue', () => ({ default: { template: '<div data-testid="v2-trend" />' } }))
vi.mock('@/features/channel-monitor-v2/MonitorSettingsPanel.vue', () => ({ default: { template: '<section data-testid="v2-settings">V2 configuration</section>' } }))
vi.mock('@/components/common/BaseDialog.vue', () => ({ default: { props: ['show'], emits: ['close'], template: '<div v-if="show" role="dialog"><slot /><button @click="$emit(\'close\')">Close</button></div>' } }))
vi.mock('@/api/channelMonitorV2', () => ({
  getSnapshot: mocks.getSnapshot, getDimensions: mocks.getDimensions,
  getMatrix: mocks.getMatrix, getErrors: mocks.getErrors,
}))
vi.mock('@/api/admin', () => ({ adminAPI: { channelMonitor: { list: mocks.legacyList } } }))
vi.mock('@/utils/featureFlags', () => ({ isChannelMonitorV1Mode: mocks.v1Mode, isChannelMonitorV2Mode: mocks.v2Mode }))

const latency = { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null }
const snapshot = {
  config: { enabled: true, refresh_interval_seconds: 60 },
  coverage: { data_through: '2026-12-10T16:00:00Z', coverage_complete: true, aggregation_lag_seconds: 0 },
  metrics: { request_count: 0, success_requests: 0, error_requests: 0, rpm: 0, error_rate: 0, cache_rate_denominator: 0, ttft: latency },
  health: { overall: 'unknown', minimum_sample: 50, score: null }, trend: [],
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.v1Mode.mockReturnValue(true)
  mocks.v2Mode.mockReturnValue(true)
  mocks.getSnapshot.mockResolvedValue(snapshot)
  mocks.getDimensions.mockResolvedValue({ platforms: [], groups: [], models: [] })
  mocks.getMatrix.mockResolvedValue({ items: [] })
  mocks.getErrors.mockResolvedValue({ items: [] })
})
async function view() {
  const wrapper = mount(ChannelMonitorView, { global: {
    plugins: [createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false })],
    stubs: { RouterLink: true },
  } })
  await flushPromises()
  return wrapper
}
describe('ChannelMonitorView V2-only route', () => {
  it('renders current V2 content without a duplicate body title or V1 navigation', async () => {
    const wrapper = await view()
    expect(wrapper.find('[data-testid="channel-overview"]').exists()).toBe(true)
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="v2-trend"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Probes')
    expect(mocks.v1Mode).not.toHaveBeenCalled()
    expect(mocks.legacyList).not.toHaveBeenCalled()
    expect(mocks.getSnapshot).toHaveBeenCalledWith(expect.objectContaining({ range: '24h' }), true, expect.any(AbortSignal))
    wrapper.unmount()
  })
  it('opens V2 configuration and refreshes the V2 overview after closing', async () => {
    const wrapper = await view()
    await wrapper.findAll('button').find(button => button.text() === 'Monitor settings')!.trigger('click')
    expect(wrapper.get('[role="dialog"]').find('[data-testid="v2-settings"]').exists()).toBe(true)
    await wrapper.get('[role="dialog"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(mocks.getSnapshot).toHaveBeenCalledTimes(2)
    expect(mocks.legacyList).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('keeps V2 available for configuration when the old system mode is selected', async () => {
    mocks.v2Mode.mockReturnValue(false)
    const wrapper = await view()
    expect(wrapper.find('[data-testid="channel-overview"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('V2 monitoring is not active')
    expect(wrapper.findAll('button').some(button => button.text() === 'Monitor settings')).toBe(true)
    expect(mocks.v1Mode).not.toHaveBeenCalled()
    expect(mocks.legacyList).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
