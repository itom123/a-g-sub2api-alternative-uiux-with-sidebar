import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { Group, UserSubscription } from '@/types'
import type { Column } from '@/components/common/types'
import { currencyRate } from '@/utils/currency'
import SubscriptionsView from '../SubscriptionsView.vue'

const { listSubscriptions, getAllGroups, resetQuota } = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  getAllGroups: vi.fn(),
  resetQuota: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: { list: listSubscriptions, resetQuota },
    groups: { getAll: getAllGroups }
  }
}))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() })
}))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({
    locale: { value: 'en' },
    t: (key: string, params: Record<string, unknown> = {}) => {
      const messages: Record<string, string> = {
        'common.notAvailable': 'N/A',
        'admin.subscriptions.daily': 'Daily',
        'admin.subscriptions.weekly': 'Weekly',
        'admin.subscriptions.monthly': 'Monthly',
        'admin.subscriptions.unlimited': 'Unlimited',
        'admin.subscriptions.windowNotActive': 'Window not active',
        'admin.subscriptions.resetInMinutes': 'Resets in {minutes}m',
        'admin.subscriptions.resetInHoursMinutes': 'Resets in {hours}h {minutes}m',
        'admin.subscriptions.resetInDaysHours': 'Resets in {days}d {hours}h',
        'admin.subscriptions.quotaEndsInMinutes': 'Quota ends in {minutes}m',
        'admin.subscriptions.quotaEndsInHoursMinutes': 'Quota ends in {hours}h {minutes}m',
        'admin.subscriptions.quotaEndsInDaysHours': 'Quota ends in {days}d {hours}h'
      }
      return (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
    }
  })
}))

const DataTableStub = defineComponent({
  name: 'DataTable',
  props: ['columns', 'data', 'selectedKeys'],
  emits: ['sort', 'update:selectedKeys'],
  template: `
    <table>
      <thead><tr><th v-for="column in columns" :key="column.key" :data-column="column.key">{{ column.label }}</th></tr></thead>
      <tbody><tr v-for="row in data" :key="row.id" :data-subscription="row.id">
        <td v-for="column in columns" :key="column.key" :data-column="column.key">
          <slot :name="'cell-' + column.key" :row="row" :value="row[column.key]" />
        </td>
      </tr></tbody>
    </table>
  `
})

const PERIODS = ['weekly'] as const
const HIDDEN_COLUMNS_KEY = 'subscription-hidden-columns'

function subscription(overrides: Partial<UserSubscription> = {}): UserSubscription {
  return {
    id: 9,
    user_id: 42,
    group_id: 3,
    status: 'active',
    starts_at: '2026-10-01T00:00:00Z',
    expires_at: '2026-12-01T00:00:00Z',
    daily_usage_usd: 0,
    weekly_usage_usd: 8,
    monthly_usage_usd: 1000,
    daily_window_start: null,
    weekly_window_start: null,
    monthly_window_start: null,
    created_at: '',
    updated_at: '',
    group: { name: 'Plan', daily_limit_usd: 10, weekly_limit_usd: 100, monthly_limit_usd: 1000 } as Group,
    ...overrides
  }
}

function mountView() {
  return mount(SubscriptionsView, {
    global: {
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /></div>' },
        DataTable: DataTableStub,
        Pagination: true,
        BaseDialog: true,
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        GroupBadge: true,
        GroupOptionItem: true,
        Icon: true,
        Teleport: true,
        RouterLink: true
      }
    }
  })
}

type ViewWrapper = ReturnType<typeof mountView>
const wrappers: ViewWrapper[] = []

async function renderRows(rows: UserSubscription[] = [subscription()]) {
  listSubscriptions.mockResolvedValue({ items: rows, total: rows.length, pages: 1 })
  const wrapper = mountView()
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

function usageCell(wrapper: ViewWrapper, period: typeof PERIODS[number], id = 9) {
  return wrapper.get(`[data-subscription="${id}"] [data-column="${period}_usage"] .subscription-usage-cell`)
}

async function openColumnSettings(wrapper: ViewWrapper) {
  await wrapper.get('button[title="admin.users.columnSettings"]').trigger('click')
}

async function togglePeriod(wrapper: ViewWrapper, label: string) {
  await wrapper.findAll('button').find(button => button.text() === label || button.attributes('aria-label') === label)!.trigger('click')
}

beforeEach(() => {
  vi.clearAllMocks()
  resetQuota.mockResolvedValue(subscription({ weekly_usage_usd: 0 }))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-01T12:00:00Z'))
  localStorage.clear()
  getAllGroups.mockResolvedValue([])
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
})

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  currencyRate.value = null
  vi.useRealTimers()
})

describe('weekly-only admin subscription controls', () => {
  it('only exposes the weekly column and slot, including the column menu', async () => {
    const wrapper = await renderRows()
    const table = wrapper.getComponent(DataTableStub)
    const columns = table.props('columns') as Column[]
    expect(columns.map(column => column.key)).toEqual(['user', 'group', 'weekly_usage', 'expires_at', 'status', 'actions'])
    expect(columns.find(column => column.key === 'weekly_usage')).toMatchObject({ sortable: false, mobileLayout: 'stacked' })
    // The columns take shares of the frame (this page's styles), so no pixel width can push the list out of it.
    expect(columns.filter(column => column.width !== undefined || column.minWidth !== undefined)).toEqual([])
    expect(table.vm.$slots['cell-daily_usage']).toBeUndefined()
    expect(table.vm.$slots['cell-monthly_usage']).toBeUndefined()
    expect(wrapper.get('th[data-column="weekly_usage"]').text()).toBe('Weekly')
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-used"]').text()).toBe('¥56.00')
    expect(usageCell(wrapper, 'weekly').get('[role="progressbar"]').attributes('aria-valuenow')).toBe('8')
    await openColumnSettings(wrapper)
    expect(wrapper.text()).not.toMatch(/Daily|Monthly/)
  })

  it('preserves zero and uses USD when exchange rates are unavailable', async () => {
    currencyRate.value = null
    const wrapper = await renderRows([subscription({ weekly_usage_usd: 0 })])
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-used"]').text()).toBe('$0.00')
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-limit"]').text()).toBe('$100.00')
  })

  it('shows only a genuinely uncapped weekly allowance as unlimited', async () => {
    const wrapper = await renderRows([subscription({ group: { name: 'Plan', daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: 1000 } as Group })])
    expect(usageCell(wrapper, 'weekly').attributes('data-state')).toBe('unlimited')
    expect(wrapper.findAll('.subscription-usage-cell')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('7000.00')
  })

  it('keeps missing weekly data unknown', async () => {
    const wrapper = await renderRows([subscription({ group: undefined })])
    expect(usageCell(wrapper, 'weekly').attributes('data-state')).toBe('unknown')
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-limit"]').text()).toBe('N/A')
    expect(usageCell(wrapper, 'weekly').text()).not.toContain('Unlimited')
  })

  it('retains over-limit weekly usage', async () => {
    const wrapper = await renderRows([subscription({ weekly_usage_usd: 125 })])
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-used"]').text()).toBe('¥875.00')
    expect(usageCell(wrapper, 'weekly').get('[data-test="usage-limit"]').text()).toBe('¥700.00')
  })

  it('uses the seven-day window and omits reset text when it has not started', async () => {
    const wrapper = await renderRows([subscription({ weekly_window_start: '2026-11-01T00:00:00Z' }), subscription({ id: 10 })])
    expect(usageCell(wrapper, 'weekly').get('.subscription-usage-cell__reset').text()).toBe('Resets in 6d 12h')
    expect(usageCell(wrapper, 'weekly', 10).find('.subscription-usage-cell__reset').exists()).toBe(false)
  })

  it('migrates the old combined usage preference to weekly only', async () => {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify(['group', 'usage']))
    const wrapper = await renderRows()
    expect((wrapper.getComponent(DataTableStub).props('columns') as Column[]).map(column => column.key)).toEqual(['user', 'expires_at', 'status', 'actions'])
    expect(JSON.parse(localStorage.getItem(HIDDEN_COLUMNS_KEY)!)).toEqual(['group', 'weekly_usage'])
    await openColumnSettings(wrapper)
    await togglePeriod(wrapper, 'Weekly')
    expect(JSON.parse(localStorage.getItem(HIDDEN_COLUMNS_KEY)!)).toEqual(['group'])
  })

  it('drops obsolete daily/monthly preferences without hiding weekly', async () => {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify(['daily_usage', 'monthly_usage']))
    const wrapper = await renderRows()
    expect(wrapper.find('th[data-column="weekly_usage"]').exists()).toBe(true)
    expect(JSON.parse(localStorage.getItem(HIDDEN_COLUMNS_KEY)!)).toEqual([])
  })

  it('persists weekly column toggles without clearing selection', async () => {
    const wrapper = await renderRows()
    const table = wrapper.getComponent(DataTableStub)
    table.vm.$emit('update:selectedKeys', [9])
    await flushPromises()
    await openColumnSettings(wrapper)
    await togglePeriod(wrapper, 'Weekly')
    expect(table.props('selectedKeys')).toEqual([9])
    const reloaded = await renderRows()
    expect(reloaded.find('th[data-column="weekly_usage"]').exists()).toBe(false)
    await openColumnSettings(reloaded)
    await togglePeriod(reloaded, 'Weekly')
    expect(reloaded.findAll('th[data-column$="_usage"]')).toHaveLength(1)
  })

  it('sends weekly-only parameters for a single quota reset', async () => {
    const wrapper = await renderRows()
    await wrapper.get('[data-testid="subscription-reset-quota"]').trigger('click')
    const dialog = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(item => item.props('title') === 'admin.subscriptions.resetQuotaTitle')!
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(resetQuota).toHaveBeenCalledWith(9, { daily: false, weekly: true, monthly: false })
  })
})
