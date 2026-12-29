import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

import type { DashboardStats } from '@/types'
import AdminUserTrendPanel from '@/components/admin/dashboard/AdminUserTrendPanel.vue'
import DashboardView from '../DashboardView.vue'

const { getSnapshotV2, getModelStats, getUserUsageTrend, getUserSpendingRanking } = vi.hoisted(() => ({
  getSnapshotV2: vi.fn(),
  getModelStats: vi.fn(),
  getUserUsageTrend: vi.fn(),
  getUserSpendingRanking: vi.fn()
}))

vi.mock('vue-chartjs', () => ({
  Line: { name: 'Line', props: ['data', 'options'], template: '<div class="line-chart" />' }
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    dashboard: {
      getSnapshotV2,
      getModelStats,
      getUserUsageTrend,
      getUserSpendingRanking
    }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError: vi.fn()
  })
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: vi.fn()
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
    })
  }
})

const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const createDashboardStats = (): DashboardStats => ({
  total_users: 0,
  today_new_users: 0,
  active_users: 0,
  hourly_active_users: 0,
  stats_updated_at: '',
  stats_stale: false,
  total_api_keys: 0,
  active_api_keys: 0,
  total_accounts: 0,
  normal_accounts: 0,
  error_accounts: 0,
  ratelimit_accounts: 0,
  overload_accounts: 0,
  total_requests: 0,
  total_input_tokens: 0,
  total_output_tokens: 0,
  total_cache_creation_tokens: 0,
  total_cache_read_tokens: 0,
  total_tokens: 0,
  total_cost: 0,
  total_actual_cost: 0,
  today_requests: 0,
  today_input_tokens: 0,
  today_output_tokens: 0,
  today_cache_creation_tokens: 0,
  today_cache_read_tokens: 0,
  today_tokens: 0,
  today_cost: 0,
  today_actual_cost: 0,
  average_duration_ms: 0,
  uptime: 0,
  rpm: 0,
  tpm: 0
})

enableAutoUnmount(afterEach)

describe('admin DashboardView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())

    getSnapshotV2.mockReset()
    getModelStats.mockReset()
    getUserUsageTrend.mockReset()
    getUserSpendingRanking.mockReset()

    getSnapshotV2.mockResolvedValue({
      stats: createDashboardStats(),
      trend: [],
      models: []
    })
    getUserUsageTrend.mockResolvedValue({
      trend: [],
      start_date: '',
      end_date: '',
      granularity: 'hour'
    })
    getUserSpendingRanking.mockResolvedValue({
      ranking: [],
      total_actual_cost: 0,
      total_requests: 0,
      total_tokens: 0,
      start_date: '',
      end_date: ''
    })
  })

  it.each([[null, '—'], [0, '0'], [17, '+17']] as const)('shows the new user count for %s', async (value, expected) => {
    getSnapshotV2.mockResolvedValueOnce({
      stats: { ...createDashboardStats(), today_new_users: value }, trend: [], models: []
    })
    const wrapper = mount(DashboardView, {
      global: { stubs: {
        RouterLink: RouterLinkStub,
        AppLayout: { template: '<div><slot /></div>' }, LoadingSpinner: true,
        Icon: true, DateRangePicker: true, Select: true, ModelDistributionChart: true,
        TokenUsageTrend: true, Line: true
      } }
    })
    await flushPromises()
    const users = wrapper.get('[data-figure="users"]')
    expect(users.get('dt').text()).toBe('admin.dashboard.users')
    expect(users.get('dt + dd').text()).toBe(expected)
  })

  it.each(['mouseenter', 'focusin', 'click'])('opens the three costs in full on %s: today from the figure, the total from the line under it', async (event) => {
    getSnapshotV2.mockResolvedValueOnce({
      stats: {
        ...createDashboardStats(),
        today_actual_cost: 2110.3344, today_account_cost: 3.5, today_cost: 2800,
        total_actual_cost: 68978963515.84, total_account_cost: null, total_cost: 68978963515.84,
      },
      trend: [], models: []
    })
    const wrapper = mount(DashboardView, {
      global: { stubs: {
        RouterLink: RouterLinkStub,
        AppLayout: { template: '<div><slot /></div>' }, LoadingSpinner: true, Teleport: true,
        Icon: true, DateRangePicker: true, Select: true, ModelDistributionChart: true,
        TokenUsageTrend: true, Line: true
      } }
    })
    await flushPromises()
    const cost = wrapper.get('[data-figure="cost"]')
    const [today, total] = cost.findAll('[tabindex="0"]')
    expect([today!.text(), total!.text()]).toEqual(['¥2.11K', 'common.total ¥68.98B'])
    const lines = () => wrapper.findAll('[role="tooltip"] dl > div').map((line) => [line.get('dt').text(), line.get('dd').text()])
    expect(lines()).toEqual([])
    await today!.trigger(event)
    expect(lines()).toEqual([['admin.dashboard.actual', '¥2,110.33'], ['admin.dashboard.accountCost', '¥3.50'], ['admin.dashboard.standard', '¥2,800.00'], ['admin.dashboard.leftOut', 'admin.dashboard.leftOutBoth']])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(lines()).toEqual([])
    await total!.trigger(event)
    expect(lines()).toEqual([['admin.dashboard.actual', '¥68,978,963,515.84'], ['admin.dashboard.accountCost', '—'], ['admin.dashboard.standard', '¥68,978,963,515.84'], ['admin.dashboard.leftOut', 'admin.dashboard.leftOutBoth']])
    // The other figures are exact as they stand.
    expect(wrapper.findAll('[data-testid="dashboard-figures"] [tabindex="0"]')).toHaveLength(2)
  })

  it('switches metrics and ignores a stale tokens response', async () => {
    let resolveTokens!: (value: any) => void
    getUserUsageTrend.mockImplementationOnce(() => new Promise(resolve => { resolveTokens = resolve }))
    getUserUsageTrend.mockResolvedValueOnce({ trend: [{ date: '2026-01-01', user_id: 2, username: 'spender', email: '', requests: 1, tokens: 10, cost: 5, actual_cost: 5 }] })
    const wrapper = mount(DashboardView, {
      global: { stubs: {
        RouterLink: RouterLinkStub,
        AppLayout: { template: '<div><slot /></div>' }, LoadingSpinner: true,
        Icon: true, DateRangePicker: true, Select: true, ModelDistributionChart: true,
        TokenUsageTrend: true
      } }
    })
    await flushPromises()
    expect(getUserUsageTrend).toHaveBeenCalledWith(expect.objectContaining({ metric: 'tokens', limit: 24 }))
    // The measure is the choice in the right quarter of the panel's title card.
    const panel = wrapper.getComponent(AdminUserTrendPanel)
    const measure = panel.findAllComponents({ name: 'Select' }).at(-1)!
    expect((measure.props('options') as Array<{ value: string }>).map((option) => option.value)).toEqual(expect.arrayContaining(['tokens', 'actual_cost']))
    measure.vm.$emit('update:modelValue', 'actual_cost')
    await flushPromises()
    expect(getUserUsageTrend).toHaveBeenCalledWith(expect.objectContaining({ metric: 'actual_cost', limit: 24 }))
    await flushPromises()
    const chart = wrapper.findComponent({ name: 'Line' })
    expect(chart.props('data').datasets[0].data).toEqual([5])
    expect(chart.props('options').scales.y.ticks.callback(5)).toBe('¥5.00')
    resolveTokens({ trend: [{ date: '2026-01-01', user_id: 1, username: 'tokens', email: '', requests: 1, tokens: 100, cost: 1, actual_cost: 1 }] })
    await flushPromises()
    expect(chart.props('data').datasets[0].data).toEqual([5])
  })

  describe('the names the models go by', () => {
    const row = (model: string, requests: number) => ({ model, requests, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: requests, cost: 0, actual_cost: 0 })
    const open = async () => {
      const wrapper = mount(DashboardView, {
        global: { stubs: {
          RouterLink: RouterLinkStub,
          AppLayout: { template: '<div><slot /></div>' }, LoadingSpinner: true,
          Icon: true, DateRangePicker: true, Select: true, ModelDistributionChart: true,
          TokenUsageTrend: true, Line: true
        } }
      })
      await flushPromises()
      return { wrapper, table: wrapper.getComponent({ name: 'ModelDistributionChart' }) }
    }

    it('starts with the model that answered, so a mapped request is not hidden', async () => {
      getSnapshotV2.mockResolvedValue({ stats: createDashboardStats(), trend: [], models: [row('served-model', 34)] })
      const { table } = await open()
      expect(getSnapshotV2).toHaveBeenCalledWith(expect.objectContaining({ include_model_stats: true, model_source: 'upstream' }))
      expect(table.props('source')).toBe('upstream')
      expect(table.props('modelStats')).toEqual([row('served-model', 34)])
    })

    it('loads only the models for another name, keeps the rows until they come, and ignores a late answer', async () => {
      getSnapshotV2.mockResolvedValue({ stats: createDashboardStats(), trend: [], models: [row('served-model', 34)] })
      const { table } = await open()
      const answers: Array<(value: unknown) => void> = []
      getModelStats.mockImplementation(() => new Promise((resolve) => { answers.push(resolve) }))
      table.vm.$emit('update:source', 'mapping')
      table.vm.$emit('update:source', 'requested')
      await flushPromises()
      expect(getModelStats.mock.calls.map(([params]) => params.model_source)).toEqual(['mapping', 'requested'])
      expect(getSnapshotV2).toHaveBeenCalledTimes(1)
      expect(table.props('source')).toBe('requested')
      expect(table.props('modelStats')).toEqual([row('served-model', 34)])
      answers[1]!({ models: [row('asked-model', 15)] })
      answers[0]!({ models: [row('asked-model -> served-model', 14)] })
      await flushPromises()
      expect(table.props('modelStats')).toEqual([row('asked-model', 15)])
    })
  })

  it('says so when nothing came back, and asks again', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    getSnapshotV2.mockReset()
    getSnapshotV2.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ stats: createDashboardStats(), trend: [], models: [] })
    const wrapper = mount(DashboardView, {
      global: { stubs: {
        RouterLink: RouterLinkStub,
        AppLayout: { template: '<div><slot /></div>' }, LoadingSpinner: true,
        Icon: true, DateRangePicker: true, Select: true, ModelDistributionChart: true,
        TokenUsageTrend: true, Line: true
      } }
    })
    await flushPromises()
    expect(wrapper.get('[role="alert"] h3').text()).toBe('admin.dashboard.failedToLoad')
    expect(wrapper.find('[data-testid="dashboard-figures"]').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="dashboard-figures"] > div')).toHaveLength(8)
    logged.mockRestore()
  })

  it('uses last 24 hours as default dashboard range', async () => {
    mount(DashboardView, {
      global: {
        stubs: {
          RouterLink: RouterLinkStub,
          AppLayout: { template: '<div><slot /></div>' },
          LoadingSpinner: true,
          Icon: true,
          DateRangePicker: true,
          Select: true,
          ModelDistributionChart: true,
          TokenUsageTrend: true,
          Line: true
        }
      }
    })

    await flushPromises()

    const now = new Date()
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)

    expect(getSnapshotV2).toHaveBeenCalledTimes(1)
    expect(getSnapshotV2).toHaveBeenCalledWith(expect.objectContaining({
      start_date: formatLocalDate(yesterday),
      end_date: formatLocalDate(now),
      granularity: 'hour'
    }))
  })
})
