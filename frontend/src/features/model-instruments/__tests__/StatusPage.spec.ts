import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { catalogI18n } from '@/__tests__/catalogI18n'
import StatusPage from '../StatusPage.vue'

const api = vi.hoisted(() => ({ getMatrix: vi.fn(), getDimensions: vi.fn() }))
vi.mock('@/api/channelMonitorV2', () => api)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, token: 't' }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { channel_monitor_enabled: true } }) }))

const HOUR = 3_600_000
const metrics = (error_rate = 0) => ({ has_observation: true, request_count: 0, error_rate, ttft: { avg_ms: 900 } })
function matrix(through = Date.now() - 60_000) {
  const end = Math.ceil(Date.now() / HOUR) * HOUR, at = (back: number) => new Date(end - back * HOUR).toISOString(), health = { error_rate: 'unknown' }
  return { coverage: { requested_start: at(24), requested_end: at(0), bucket_seconds: 3600, data_through: new Date(through).toISOString(), aggregation_lag_seconds: 10 }, items: [
    { platform: 'openai', model: 'gpt-now', metrics: metrics(), health, buckets: [{ bucket_start: at(1), metrics: metrics(), health }] },
    { platform: 'openai', model: 'gpt-ill', metrics: metrics(1), health, buckets: [{ bucket_start: at(1), metrics: metrics(1), health }] },
    { platform: 'anthropic', model: 'claude-silent', metrics: metrics(), health, buckets: [] },
  ] }
}
let wrapper: ReturnType<typeof render>
const render = () => mount(StatusPage, { global: { plugins: [catalogI18n()], stubs: { AppLayout: { template: '<main><slot /></main>' }, Select: true } } })
const models = () => wrapper.findAll('.ins-credits [data-ins]').map(row => row.attributes('data-ins'))
beforeEach(() => { vi.clearAllMocks(); api.getMatrix.mockResolvedValue(matrix()); api.getDimensions.mockResolvedValue({ groups: [], platforms: [], models: [] }) })
afterEach(() => wrapper.unmount())

describe('model status', () => {
  it('names only models with a request, the faulty first, counts them, and never says "not yet observed"', async () => {
    wrapper = render(); await flushPromises()
    expect(models()).toEqual(['openai:gpt-ill', 'openai:gpt-now'])
    expect(wrapper.findAll('[role="tab"]').map(tab => tab.text().replace(/\s/g, ''))).toEqual(['全部2', '可用1', '异常1'])
    expect(wrapper.text()).not.toContain('待观测')
  })
  it('narrows by state and by name, and reads another range', async () => {
    wrapper = render(); await flushPromises()
    await wrapper.findAll('[role="tab"]')[2]!.trigger('click')
    expect(models()).toEqual(['openai:gpt-ill'])
    await wrapper.findAll('.ag-segmented button')[3]!.trigger('click'); await flushPromises()
    expect(api.getMatrix.mock.calls.at(-1)![0]).toMatchObject({ range: '30d' })
  })
  it('does not let old data speak for the present', async () => {
    api.getMatrix.mockResolvedValue(matrix(Date.now() - 6 * HOUR))
    wrapper = render(); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).not.toBe('')
    expect(wrapper.get('.ins-credits').text()).not.toContain('可用')
  })
  it('says that nothing could be read, offers another try, and forgets what a reader may no longer see', async () => {
    api.getMatrix.mockRejectedValueOnce(new Error('down'))
    wrapper = render(); await flushPromises()
    expect(wrapper.get('[role="alert"]').find('button').exists()).toBe(true)
    expect(wrapper.find('[role="tab"]').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click'); await flushPromises()
    expect(models()).toHaveLength(2)
    api.getMatrix.mockRejectedValueOnce({ response: { status: 403 } })
    await wrapper.get('.ag-record-tools .btn').trigger('click'); await flushPromises()
    expect(models()).toHaveLength(0)
  })
})
