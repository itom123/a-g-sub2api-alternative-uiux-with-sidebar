import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useAuthStore } from '@/stores/auth'
import Select from '@/components/common/Select.vue'
import UserDashboardRefreshControl from '@/components/user/dashboard/core/UserDashboardRefreshControl.vue'
import { choice } from '@/components/user/dashboard/__tests__/choices'
import DashboardView from '../DashboardView.vue'

const api = vi.hoisted(() => ({
  profile: vi.fn(), stats: vi.fn(), rangeStats: vi.fn(), trend: vi.fn(), snapshot: vi.fn(), query: vi.fn(), errors: vi.fn(), errorDetail: vi.fn(), quotas: vi.fn(), keys: vi.fn(), batch: vi.fn(), daily: vi.fn(), models: vi.fn(), auth: { user: { id: 1 } as { id: number } | null },
}))
vi.mock('@/stores/auth', async () => { const { reactive } = await import('vue'); return { useAuthStore: () => reactive(api.auth) } })
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => ({ fetchActiveSubscriptions: vi.fn().mockResolvedValue([]) }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { subscription_enabled: false } }) }))
vi.mock('@/api/user', () => ({ getProfile: api.profile, getMyPlatformQuotas: api.quotas }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: api.keys } }))
vi.mock('@/api/redeem', () => ({ default: { getHistory: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50, pages: 1 }) } }))
vi.mock('@/api/usage', () => ({ usageAPI: { getDashboardStats: api.stats, getStatsByRange: api.rangeStats, getDashboardTrend: api.trend, getDashboardSnapshotV2: api.snapshot, query: api.query, listMyErrorRequests: api.errors, getMyErrorDetail: api.errorDetail, getDashboardApiKeysUsage: api.batch, getMyApiKeyDailyUsage: api.daily, getDashboardModels: api.models } }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string, params?: unknown) => key + (params ? JSON.stringify(params) : '') }) }))

const options = { global: { stubs: {
  AppLayout: { template: '<main><slot /></main>' }, PageLoading: { template: '<div data-testid="page-loading" />' },
  UserDashboardStats: { props: ['rolling30', 'profile'], template: '<div><slot name="alert"/><slot name="date-control"/><slot name="refresh-control"/><slot name="range-detail"/><div v-if="profile" data-testid="stats-stub">{{ JSON.stringify(rolling30) }}</div><slot name="stale"/><slot name="usage"/><slot name="keys"/><slot name="activity"/><slot name="errors"/></div>' }, UserDashboardSubscriptions: true, UserDashboardCharts: { props: ['trend'], template: '<div data-testid="charts-stub" :data-days="trend.map((point) => point.date).join()" />' }, UserDashboardSpendExplorer: { template: '<div data-testid="explorer-stub" />' },
  UserDashboardKeyRanking: { props: ['rows', 'unavailable'], template: '<div data-testid="keys-stub" :data-unavailable="unavailable">{{ JSON.stringify(rows) }}</div>' }, UserDashboardKeyDrilldown: { template: '<div />' }, UserDashboardActiveNow: { template: '<div data-testid="active-stub" />' }, UserDashboardConsistency: { props: ['summary'], template: '<div data-testid="consistency-stub">{{ summary ? JSON.stringify(summary) : "" }}</div>' }, UserDashboardErrors: { emits: ['select-error'], template: '<button data-testid="open-error" @click="$emit(\'select-error\', 42)">error</button>' },
} } }
const wrappers: ReturnType<typeof mount>[] = []
function render() { const wrapper = mount(DashboardView, options); wrappers.push(wrapper); return wrapper }
function profile(id = 1, balance = 20) { return { id, balance } as any }
function stats() { return { total_api_keys: 2, active_api_keys: 1, total_requests: 3, total_input_tokens: 2, total_output_tokens: 3, total_cache_creation_tokens: 1, total_cache_read_tokens: 1, total_tokens: 7, total_actual_cost: 2, today_requests: 1, today_input_tokens: 1, today_output_tokens: 1, today_cache_creation_tokens: 0, today_cache_read_tokens: 0, today_tokens: 2, today_actual_cost: .5, average_duration_ms: 100, rpm: 1, tpm: 2, by_platform: [] } }
function rangeStats() { return { total_requests: 3, total_input_tokens: 2, total_output_tokens: 3, total_cache_tokens: 1, total_cache_read_tokens: 1, total_cache_creation_tokens: 0, total_tokens: 6, total_cost: 2, total_actual_cost: 2, average_duration_ms: 100 } }
function setup() {
  api.profile.mockResolvedValue(profile()); api.stats.mockResolvedValue(stats()); api.rangeStats.mockResolvedValue(rangeStats()); api.trend.mockResolvedValue({ trend: [] }); api.snapshot.mockResolvedValue({ trend: [], models: [], groups: [] }); api.query.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1000, pages: 1 }); api.errors.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10, pages: 1 }); api.quotas.mockResolvedValue({ platform_quotas: [] }); api.keys.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1000, pages: 1 }); api.batch.mockResolvedValue({ stats: {} }); api.daily.mockResolvedValue({ items: [] }); api.models.mockResolvedValue({ models: [] }); api.errorDetail.mockResolvedValue({});
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-01T12:00:00Z')); vi.clearAllMocks(); localStorage.clear(); api.auth.user = { id: 1 }; Object.defineProperty(document, 'hidden', { configurable: true, value: false }); setup() })
afterEach(() => { wrappers.splice(0).forEach(w => w.unmount()); vi.useRealTimers() })

/** The two choices of the title card: the period, and how often the page refreshes. */
type View = ReturnType<typeof mount>
const choosePeriod = (wrapper: View, preset: string) => choice(wrapper, 'date-presets').choose(preset)
const interval = (wrapper: View) => wrapper.getComponent(UserDashboardRefreshControl).getComponent(Select)

const calls = () => JSON.stringify({ get: api.profile.mock.calls, stats: api.stats.mock.calls, range: api.rangeStats.mock.calls, trend: api.trend.mock.calls, snapshot: api.snapshot.mock.calls, query: api.query.mock.calls, errors: api.errors.mock.calls, quotas: api.quotas.mock.calls, keys: api.keys.mock.calls, batch: api.batch.mock.calls })

describe('DashboardView orchestration', () => {
  it('places recent errors in their own full-width row after stability and activity', async () => {
    const wrapper = render(); await flushPromises()
    const order = wrapper.findAll('[data-testid="consistency-stub"], [data-testid="active-stub"], [data-testid="account-errors-row"]')
    expect(order.map((part) => part.attributes('data-testid'))).toEqual(['consistency-stub', 'active-stub', 'account-errors-row'])
    // One under the other, each from wall to wall: none shares a row with another.
    expect(new Set(order.map((part) => part.element.parentElement)).size).toBe(1)
    expect(wrapper.find('.account-activity-split').exists()).toBe(false)
  })
  it('supports all six presets and rejects reversed or 31-day custom ranges', async () => {
    const wrapper = render(); await flushPromises()
    const before = api.rangeStats.mock.calls.length
    for (const preset of ['today', '7d', 'thisWeek', 'lastWeek', 'thisMonth', '30d']) { await choosePeriod(wrapper, preset); await flushPromises() }
    expect(api.rangeStats.mock.calls.length).toBeGreaterThanOrEqual(before + 12)
    const afterPresets = api.rangeStats.mock.calls.length
    await choosePeriod(wrapper, 'custom'); await flushPromises()
    const dates = wrapper.findAll('input[type=date]')
    await dates[0].setValue('2026-11-02'); await dates[1].setValue('2026-11-01'); await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('accountInsights.range.invalid')
    expect(api.rangeStats.mock.calls.length).toBe(afterPresets + 2)
    await dates[0].setValue('2026-10-01'); await dates[1].setValue('2026-11-01'); await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('accountInsights.range.invalid')
    expect(api.rangeStats.mock.calls.length).toBe(afterPresets + 2)
  })
  it('defaults to 30 seconds and maps the legacy opt-out to off', async () => {
    const wrapper = render(); await flushPromises()
    expect(interval(wrapper).attributes('data-value')).toBe('30')
    interval(wrapper).vm.$emit('update:modelValue', 900)
    expect(localStorage.getItem('account-insights:refresh-interval:1')).toBe('900')
    wrapper.unmount(); localStorage.clear(); localStorage.setItem('account-usage-auto-refresh:1', 'false')
    const next = render(); await flushPromises()
    expect(interval(next).attributes('data-value')).toBe('0')
  })
  it('identifies both invalid dates and clears the error after a correction', async () => {
    const wrapper = render()
    await flushPromises()
    await choosePeriod(wrapper, 'custom')
    const dates = wrapper.findAll('input[type=date]')
    await dates[0].setValue('2026-03-01')
    await dates[1].setValue('2026-03-31')
    await flushPromises()
    const id = wrapper.get('[role=alert]').attributes('id')
    expect(id).toBeTruthy()
    for (const field of dates) {
      expect(field.attributes('aria-invalid')).toBe('true')
      expect(field.attributes('aria-describedby')).toBe(id)
    }
    await dates[1].setValue('2026-03-30')
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    for (const field of dates) {
      expect(field.attributes('aria-invalid')).not.toBe('true')
      expect(field.attributes('aria-describedby')).toBeUndefined()
    }
  })
  it('explains a 31-day month and moves the preset to the new month at the next refresh', async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 50))
    const wrapper = render()
    await flushPromises()
    const count = api.snapshot.mock.calls.length
    await choosePeriod(wrapper, 'thisMonth')
    expect(wrapper.get('[role=alert]').text()).toContain('accountInsights.range.monthLimit')
    expect(api.snapshot).toHaveBeenCalledTimes(count)
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(api.snapshot.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2027-01-01', end_date: '2027-01-01' })
  })
  it('keeps a custom period fixed at local midnight', async () => {
    vi.setSystemTime(new Date(2026, 10, 1, 23, 59, 50))
    const wrapper = render()
    await flushPromises()
    await choosePeriod(wrapper, 'custom')
    await flushPromises()
    const count = api.snapshot.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(api.snapshot).toHaveBeenCalledTimes(count + 1)
    expect(api.snapshot.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-10-26', end_date: '2026-11-01' })
  })
  it('keeps the last chart until the requested range is ready', async () => {
    const days = (...dates: string[]) => ({ trend: dates.map((date) => ({ date })), models: [], groups: [] })
    api.snapshot.mockResolvedValue(days('2026-10-31'))
    const wrapper = render()
    await flushPromises()
    const chart = () => wrapper.get('[data-testid="charts-stub"]').attributes('data-days')
    expect(chart()).toBe('2026-10-31')
    let first!: () => void
    let last!: () => void
    api.snapshot
      .mockReturnValueOnce(new Promise(resolve => { first = () => resolve(days('2026-11-01')) }))
      .mockReturnValueOnce(new Promise(resolve => { last = () => resolve(days('2026-10-19', '2026-10-20')) }))
    await choosePeriod(wrapper, 'today')
    await choosePeriod(wrapper, 'lastWeek')
    first()
    await flushPromises()
    const pending = chart()
    last()
    await flushPromises()
    expect(pending).toBe('2026-10-31')
    expect(chart()).toBe('2026-10-19,2026-10-20')
  })
  it('switches accounts while an old refresh is pending and closes old details', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-testid="open-error"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="account-error-detail"]').exists()).toBe(true)
    let complete!: () => void
    api.profile
      .mockReturnValueOnce(new Promise(resolve => { complete = () => resolve(profile(1)) }))
      .mockResolvedValueOnce(profile(2))
    await wrapper.get('[data-testid="refresh-button"]').trigger('click')
    useAuthStore().user = { id: 2 }
    await flushPromises()
    complete()
    await flushPromises()
    expect(api.profile).toHaveBeenCalledTimes(3)
    expect(wrapper.get('[data-testid="account-usage-page"]').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('[data-testid="stats-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="account-error-detail"]').exists()).toBe(false)
    expect(useAuthStore().user?.id).toBe(2)
  })
  it('supports every refresh interval choice', async () => {
    const wrapper = render(); await flushPromises()
    for (const value of [0, 30, 60, 300, 900]) {
      interval(wrapper).vm.$emit('update:modelValue', value); await nextTick()
      expect(interval(wrapper).attributes('data-value')).toBe(String(value))
    }
  })
  it('stops both timers while hidden and refreshes once on return', async () => {
    render()
    await flushPromises()
    const initial = api.stats.mock.calls.length
    const visibleTimers = vi.getTimerCount()
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(visibleTimers - 2)
    await vi.advanceTimersByTimeAsync(60000)
    expect(api.stats).toHaveBeenCalledTimes(initial)
    // Other mount timeouts can expire during the hidden minute.
    const hiddenTimers = vi.getTimerCount()
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(api.stats).toHaveBeenCalledTimes(initial + 1)
    expect(vi.getTimerCount()).toBe(hiddenTimers + 2)
  })
  it('retains the last good snapshot and shows a stale notice after optional failure', async () => { const wrapper = render(); await flushPromises(); api.snapshot.mockRejectedValueOnce(new Error('offline')); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await flushPromises(); expect(wrapper.get('[role=status]').text()).toContain('accountInsights.staleNotice'); expect(wrapper.find('[data-testid="stats-stub"]').exists()).toBe(true) })
  it('shows a retryable error when a required initial request fails', async () => {
    api.profile.mockRejectedValueOnce(new Error('offline'))
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('accountInsights.loadFailed')
    expect(wrapper.find('[data-testid="stats-stub"]').exists()).toBe(false)
    await wrapper.get('[role=alert] button').trigger('click'); await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="stats-stub"]').exists()).toBe(true)
  })
  it('does not overlap automatic calls and cleans up on unmount', async () => { const wrapper = render(); await flushPromises(); const pending = new Promise<ReturnType<typeof stats>>(() => {}) ; api.stats.mockReturnValueOnce(pending); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await vi.advanceTimersByTimeAsync(90000); expect(api.stats).toHaveBeenCalledTimes(2); const count = api.stats.mock.calls.length; wrapper.unmount(); await vi.advanceTimersByTimeAsync(90000); expect(api.stats.mock.calls.length).toBe(count) })
  it('ignores stale responses from an older refresh', async () => { const wrapper = render(); await flushPromises(); let resolveOld!: (value: any) => void; const old = new Promise(resolve => { resolveOld = resolve }); api.snapshot.mockReturnValueOnce(old).mockResolvedValueOnce({ trend: [{ date: 'new' }], models: [], groups: [] }); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await flushPromises(); resolveOld({ trend: [{ date: 'old' }], models: [], groups: [] }); await flushPromises(); expect(wrapper.find('[role=status]').exists()).toBe(false) })
  it('clears the old account on account switch and commits only the new profile', async () => { const wrapper = render(); await flushPromises(); api.profile.mockReturnValueOnce(new Promise(() => {})); useAuthStore().user = { id: 2 }; await nextTick(); await flushPromises(); expect(api.profile.mock.calls.length).toBeGreaterThanOrEqual(2); expect(wrapper.find('[data-testid="stats-stub"]').exists()).toBe(false) })
  it('feeds rolling and consistency cards from identical 30-day totals and keeps them fixed across presets', async () => {
    api.rangeStats.mockImplementation(async (params: { start_date: string }) => params.start_date === '2026-10-03' ? { total_requests: 40, total_input_tokens: 0, total_output_tokens: 0, total_cache_tokens: 0, total_cache_read_tokens: 0, total_cache_creation_tokens: 0, total_tokens: 10500, total_cost: 3, total_actual_cost: 3, average_duration_ms: 100 } : rangeStats())
    api.trend.mockResolvedValue({ trend: Array.from({ length: 7 }, (_, index) => ({ date: `2026-10-${25 + index}`, requests: index < 5 ? 6 : 5, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: index < 5 ? 1575 : 1312.5, cost: 0, actual_cost: 0 })) })
    const wrapper = render(); await flushPromises()
    const first = wrapper.get('[data-testid="consistency-stub"]').text()
    expect(first).toContain('"requests":40')
    expect(first).toContain('"activeDays30":7')
    expect(first).toContain('"callsPerActiveDay":5.714')
    expect(first).toContain('"tokensPerCall":263')
    const rolling = wrapper.find('[data-testid="stats-stub"]')
    expect(rolling.text()).toContain('"requests":40')
    expect(rolling.text()).toContain('"tokensPerCall":263')
    await choosePeriod(wrapper, 'today'); await flushPromises()
    expect(wrapper.get('[data-testid="consistency-stub"]').text()).toBe(first)
    expect(wrapper.find('[data-testid="stats-stub"]').text()).toContain('"requests":40')
    expect(wrapper.find('[data-testid="stats-stub"]').text()).toContain('"tokensPerCall":263')
  })
  it('renders fetched error details while keeping the response body hidden until requested', async () => {
    api.errors.mockResolvedValueOnce({ items: [{ id: 42, created_at: '2026-11-01T11:00:00Z', model: 'model-a', inbound_endpoint: '/v1/messages', status_code: 502, category: 'upstream', platform: 'anthropic', message: 'safe message', key_name: 'key-a' }], total: 1, page: 1, page_size: 10, pages: 1 })
    api.errorDetail.mockResolvedValueOnce({ id: 42, created_at: '2026-11-01T11:00:00Z', model: 'model-a', inbound_endpoint: '/v1/messages', status_code: 502, category: 'upstream', platform: 'anthropic', message: 'safe message', key_name: 'key-a', key_deleted: false, error_body: '{"secret":"hidden"}', upstream_status_code: 503 })
    const wrapper = render(); await flushPromises(); await wrapper.get('[data-testid="open-error"]').trigger('click'); await flushPromises()
    expect(api.errorDetail).toHaveBeenCalledWith(42); expect(wrapper.get('[data-testid="account-error-detail"]').text()).toContain('safe message'); expect(wrapper.get('[data-testid="account-error-detail"]').text()).toContain('503'); expect(wrapper.find('[data-testid="account-error-body"]').exists()).toBe(false)
    await wrapper.get('[data-testid="account-error-body-toggle"]').trigger('click'); expect(wrapper.get('[data-testid="account-error-body"]').text()).toContain('hidden')
  })
  it('reads an error again when its details could not be read', async () => {
    api.errorDetail.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 42, created_at: '2026-11-01T11:00:00Z', model: 'model-a', status_code: 502, message: 'safe message' })
    const wrapper = render(); await flushPromises(); await wrapper.get('[data-testid="open-error"]').trigger('click'); await flushPromises()
    const room = wrapper.get('[data-testid="account-error-detail"]')
    expect(room.get('[role="alert"] h3').text()).toBe('accountInsights.errors.loadFailed')
    await room.get('[role="alert"] button').trigger('click'); await flushPromises()
    expect(api.errorDetail.mock.calls).toEqual([[42], [42]])
    expect(room.find('[role="alert"]').exists()).toBe(false); expect(room.text()).toContain('safe message')
  })
  it('queues exactly one manual refresh while a refresh is in flight', async () => {
    const wrapper = render(); await flushPromises(); let resolveStats!: (value: any) => void; api.stats.mockReturnValueOnce(new Promise(resolve => { resolveStats = resolve }))
    await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await wrapper.get('[data-testid="refresh-button"]').trigger('click'); expect(api.stats).toHaveBeenCalledTimes(2)
    resolveStats(stats()); await flushPromises(); expect(api.stats).toHaveBeenCalledTimes(3); await flushPromises(); expect(api.stats).toHaveBeenCalledTimes(3)
  })
  it('requests exact aggregate sections and never scans raw logs or a capped key list', async () => {
    render(); await flushPromises()
    expect(api.snapshot.mock.calls[0][0].include_key_activity).toBe(true)
    expect(api.query).not.toHaveBeenCalled()
    expect(api.keys).not.toHaveBeenCalled()
    expect(api.batch).not.toHaveBeenCalled()
  })
  it('renders more than 1000 aggregate keys and >5000 requests without client scans', async () => {
    const key = { api_key_id: 1, key_name: 'Exact key', status: 'active', deleted: false, range_actual_cost: 3, lifetime_actual_cost: 9, today_actual_cost: 1, requests: 6001, input_tokens: 1, cache_creation_tokens: 2, cache_read_tokens: 3, output_tokens: 4, total_tokens: 10, favourite_model: 'requested', last_used_at: null }
    api.snapshot.mockResolvedValue({ trend: [], models: [], groups: [], key_activity_status: 'available', key_activity: { coverage: 'retained_logs', keys: Array.from({ length: 1005 }, (_, index) => ({ ...key, api_key_id: index + 1 })), active_windows: [] } })
    const wrapper = render(); await flushPromises()
    const rows = JSON.parse(wrapper.get('[data-testid="keys-stub"]').text())
    expect(rows).toHaveLength(1005)
    expect(rows[0].requests).toBe(6001)
    expect(rows[0].lifetimeCostUsd).toBe(9)
    expect(api.query).not.toHaveBeenCalled()
    expect(api.keys).not.toHaveBeenCalled()
  })
  it('marks a missing or unavailable aggregate section instead of sampling or inventing zero', async () => {
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="keys-stub"]').attributes('data-unavailable')).toBe('true')
    api.snapshot.mockResolvedValue({ trend: [], models: [], groups: [], key_activity_status: 'unavailable', key_activity: null })
    await wrapper.get('[data-testid="refresh-button"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="keys-stub"]').attributes('data-unavailable')).toBe('true')
    expect(api.query).not.toHaveBeenCalled()
  })
  it('never sends a user_id field in any captured request', async () => { render(); await flushPromises(); expect(calls()).not.toMatch(/user_id/) })
})
