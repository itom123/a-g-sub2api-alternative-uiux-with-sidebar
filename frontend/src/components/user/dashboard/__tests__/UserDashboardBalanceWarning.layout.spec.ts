// The account notices' layout. PR 52's rules are covered by UserDashboardBalanceWarning.spec.ts; this checks what the
// redesign adds: one titled room per notice with its signal, the unknown frame, one floor that ends with 充值.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import UserDashboardBalanceWarning from '../core/UserDashboardBalanceWarning.vue'
import type { PublicSettings, User, UserSubscription } from '@/types'
import { currencyRate } from '@/utils/currency'

const mocks = vi.hoisted(() => ({ usage: vi.fn(), progress: vi.fn(), push: vi.fn(), fetch: vi.fn(), store: null as any, app: null as any }))
vi.mock('@/api/usage', () => ({ usageAPI: { query: mocks.usage } }))
vi.mock('@/api/subscriptions', () => ({ default: { getSubscriptionsProgress: mocks.progress } }))
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => mocks.store }))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks.app }))
vi.mock('@/utils/featureFlags', () => ({ FeatureFlags: { subscription: 'subscription' }, isFeatureFlagEnabled: () => true }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

const user = (over: Partial<User> = {}) => ({ id: 7, balance: 20, frozen_balance: 0, balance_notify_threshold: 10, balance_overflow_enabled: true, balance_overflow_admin_allowed: true, ...over }) as User
const sub = (id: number, used: number) => ({ id, user_id: 7, group_id: id, status: 'active', weekly_usage_usd: used, daily_usage_usd: 0, monthly_usage_usd: 0, weekly_window_start: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', group: { name: `Plan ${id}`, weekly_limit_usd: 100, daily_limit_usd: null, monthly_limit_usd: null } }) as UserSubscription
const wrappers: ReturnType<typeof mount>[] = []
function render(profile = user(), over: { topUp?: boolean } = {}) {
  const wrapper = mount(UserDashboardBalanceWarning, { props: { profile, ...over }, global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot/></a>' } } } })
  wrappers.push(wrapper)
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear()
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
  mocks.usage.mockResolvedValue({ items: [] }); mocks.progress.mockResolvedValue([]); mocks.fetch.mockResolvedValue([])
  mocks.store = reactive({ currentSubscriptions: [], lastFetchedAt: Date.now(), error: null, fetchActiveSubscriptions: mocks.fetch })
  mocks.app = reactive({ publicSettingsLoaded: true, cachedPublicSettings: { balance_low_notify_threshold: 5, payment_enabled: true } as PublicSettings })
})
afterEach(() => { wrappers.forEach(wrapper => wrapper.unmount()); wrappers.length = 0 })

describe('account notices layout', () => {
  it('gives every notice its own titled room with its signal: alert, warning, then the pools and fallback', async () => {
    mocks.store.currentSubscriptions = [sub(1, 85)]
    const wrapper = render(user({ balance: 0, frozen_balance: 10 })); await flushPromises()
    const rows = wrapper.findAll('.account-notice')
    expect(rows.map(row => row.attributes('data-tone'))).toEqual(['crit', 'warn', 'info'])
    expect(rows.every(row => row.find('.account-notice-title').exists() && row.find('svg.account-notice-icon').exists())).toBe(true)
    expect(rows[2].get('.account-notice-title').text()).toBe('serviceNotices.policyTitle')
    expect(rows[2].text()).toContain('serviceNotices.independentPools')
  })

  const charge = () => mocks.usage.mockResolvedValue({ items: [{ id: 1, user_id: 7, billing_type: 0, actual_cost: 0.5, group_id: 1, group: { name: 'Plan 1' }, created_at: new Date().toISOString() }] })

  it('holds what can be done in one floor: the plans, and 充值 at its end as the main act; a charge ends with the way to its records', async () => {
    mocks.store.currentSubscriptions = [sub(1, 100)]
    charge()
    const wrapper = render(); await flushPromises()
    const actions = [...wrapper.get('.account-notice-actions').element.children]
    expect(actions.at(-1)!.getAttribute('data-testid')).toBe('service-top-up')
    expect(actions.slice(0, -1).map(action => action.getAttribute('href'))).toEqual(['/purchase?tab=subscription', '/subscriptions'])
    expect(wrapper.findAll('.account-notice a').map(way => way.attributes('href'))).toEqual(['/usage'])
    expect(wrapper.get('[data-testid="wallet-evidence"]').element.lastElementChild!.getAttribute('href')).toBe('/usage')
  })

  it('opens no row for a 充值 the page already has (owner, 6 December), and keeps what is left of the floor', async () => {
    charge()
    const spent = render(user(), { topUp: false }); await flushPromises()
    expect(spent.find('[data-testid="wallet-evidence"] a[href="/usage"]').exists()).toBe(true)
    expect(spent.find('.account-notice-actions').exists()).toBe(false)
    const low = render(user({ balance: 3 }), { topUp: false }); await flushPromises()
    expect(low.find('[data-testid="balance-warning"]').exists()).toBe(true)
    expect(low.find('.account-notice-actions').exists()).toBe(false)
    mocks.store.currentSubscriptions = [sub(1, 100)]
    const pools = render(user(), { topUp: false }); await flushPromises()
    expect(pools.find('[data-testid="service-top-up"]').exists()).toBe(false)
    expect(pools.findAll('.account-notice-actions a').map(way => way.attributes('href'))).toEqual(['/purchase?tab=subscription', '/subscriptions'])
  })

  it('puts 充值 in ink only where the balance itself is the problem', async () => {
    mocks.store.currentSubscriptions = [sub(1, 100)]
    const pools = render(); await flushPromises()
    expect(pools.get('[data-testid="service-top-up"]').classes()).toContain('btn-secondary')
    const low = render(user({ balance: 3 })); await flushPromises()
    expect(low.get('[data-testid="service-top-up"]').classes()).toContain('btn-primary')
  })

  it('shows data that did not refresh in the dashed unknown frame, not as a notice', async () => {
    mocks.progress.mockRejectedValue(new Error('offline'))
    mocks.store.currentSubscriptions = [sub(1, 85)]
    const wrapper = render(); await flushPromises()
    const unknown = wrapper.get('[data-testid="service-notices-unavailable"]')
    expect(unknown.classes()).toContain('account-notice-unknown')
    expect(unknown.attributes('role')).toBe('status')
    expect(unknown.element.closest('.account-notice')).toBeNull()
  })

  it('keeps the threshold control and its note inside the balance notice', async () => {
    const wrapper = render(user({ balance: 3 })); await flushPromises()
    const balance = wrapper.get('[data-testid="balance-warning"]')
    expect(balance.attributes('data-tone')).toBe('warn')
    expect(balance.get('.account-notice-threshold [data-testid="warning-threshold"]').exists()).toBe(true)
    expect(balance.get('.account-notice-note').text()).toBe('serviceNotices.thresholdNote')
  })
})
