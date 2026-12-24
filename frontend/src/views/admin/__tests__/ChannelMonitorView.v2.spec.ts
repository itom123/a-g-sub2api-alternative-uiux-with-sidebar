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
  it('says over the figures that they are old or incomplete, and calls nothing healthy then', async () => {
    const good = { ...snapshot, coverage: { ...snapshot.coverage, data_through: new Date().toISOString(), bucket_seconds: 900 }, metrics: { ...snapshot.metrics, request_count: 90 }, health: { overall: 'healthy', minimum_sample: 50, score: 96 } }
    const row = (id: number, overall: string) => ({ platform: 'openai', group_id: id, group_name: `Group ${id}`, metrics: { request_count: 90, error_rate: 0, ttft: latency }, health: { overall } })
    mocks.getSnapshot.mockResolvedValue(good)
    mocks.getMatrix.mockResolvedValue({ items: [row(1, 'healthy'), row(2, 'unknown')] })
    const states = (wrapper: Awaited<ReturnType<typeof view>>) => wrapper.findAll('.channel-overview-table tbody .channel-overview-state').map(state => state.text())
    const fresh = await view()
    expect(fresh.find('[data-testid="monitor-limits"]').exists()).toBe(false)
    expect(fresh.get('.channel-overview-star').text()).toContain('Healthy')
    expect(states(fresh)).toEqual(['Healthy', 'Unrated'])
    fresh.unmount()
    mocks.getSnapshot.mockResolvedValue({ ...good, coverage: { ...good.coverage, data_through: new Date(Date.now() - 3 * 3600_000).toISOString(), coverage_complete: false } })
    const old = await view()
    expect(old.get('[data-testid="monitor-limits"]').text()).toContain('out of date')
    expect(old.get('[data-testid="monitor-limits"]').text()).toContain('not fully covered')
    expect(old.get('.channel-overview-star').text()).not.toContain('Healthy')
    expect(states(old)).toEqual(['Out of date', 'Unrated'])
    old.unmount()
  })
  it('folds a long list of quiet groups behind its count, never one that needs a look', async () => {
    const row = (id: number, overall: string) => ({ platform: 'openai', group_id: id, group_name: `Group ${id}`, metrics: { request_count: 100 - id, error_rate: 0, ttft: latency }, health: { overall } })
    mocks.getMatrix.mockResolvedValue({ items: Array.from({ length: 24 }, (_, index) => row(index + 1, index === 20 ? 'critical' : 'healthy')) })
    const wrapper = await view()
    const listed = () => wrapper.findAll('.channel-overview-table').at(0)!.findAll('tbody tr')
    expect(listed()).toHaveLength(9)
    expect(listed().at(-1)!.text()).toContain('Group 21')
    const more = wrapper.findAll('button').find(button => button.text() === '15 more groups')!
    expect(more.attributes('aria-expanded')).toBe('false')
    await more.trigger('click')
    expect(more.attributes('aria-expanded')).toBe('true')
    expect(listed()).toHaveLength(24)
    wrapper.unmount()
  })
  it('keeps its place while the first answer is on its way: both filters stand and wait', async () => {
    let answer: (value: unknown) => void = () => {}
    mocks.getSnapshot.mockReturnValueOnce(new Promise(resolve => { answer = resolve }))
    const wrapper = await view()
    const filters = () => wrapper.findAll('[data-testid="monitor-platform"] button, [data-testid="monitor-group"] button')
    expect(filters().map(filter => filter.attributes('disabled'))).toEqual(['', ''])
    answer(snapshot)
    await flushPromises()
    // Nothing to choose between: they leave again.
    expect(filters()).toHaveLength(0)
    wrapper.unmount()
  })
  it('offers another try when nothing could be read, and keeps the last result when a refresh fails', async () => {
    mocks.getSnapshot.mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = await view()
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not load the observations')
    expect(wrapper.find('.channel-overview-star').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    mocks.getSnapshot.mockRejectedValueOnce(new Error('unavailable'))
    await wrapper.get('[data-testid="refresh-button"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('These are the last results')
    expect(wrapper.find('.channel-overview-star').exists()).toBe(true)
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
