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
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, args?: Record<string, unknown>) => `${key}${args ? JSON.stringify(args) : ''}`, locale: { value: 'en' } }) }))
const user = (over: Partial<User> = {}) => ({ id: 7, balance: 20, frozen_balance: 0, balance_notify_threshold: 10, balance_overflow_enabled: true, balance_overflow_admin_allowed: true, ...over }) as User
const sub = (id: number, used: number) => ({ id, user_id: 7, group_id: id, status: 'active', weekly_usage_usd: used, daily_usage_usd: 0, monthly_usage_usd: 0, weekly_window_start: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', group: { name: `Plan ${id}`, weekly_limit_usd: 100, daily_limit_usd: null, monthly_limit_usd: null } }) as UserSubscription
const wrappers: ReturnType<typeof mount>[] = []
function render(profile = user()) { const wrapper = mount(UserDashboardBalanceWarning, { props: { profile }, global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot/></a>' } } } }); wrappers.push(wrapper); return wrapper }
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear()
  mocks.usage.mockResolvedValue({ items: [] }); mocks.progress.mockResolvedValue([]); mocks.fetch.mockResolvedValue([])
  mocks.store = reactive({ currentSubscriptions: [], lastFetchedAt: Date.now(), error: null, fetchActiveSubscriptions: mocks.fetch })
  mocks.app = reactive({ publicSettingsLoaded: true, cachedPublicSettings: { balance_low_notify_threshold: 5, payment_enabled: true } as PublicSettings })
})
afterEach(() => { wrappers.forEach(wrapper => wrapper.unmount()); wrappers.length = 0 })
describe('personal account service warnings', () => {
  it('responds immediately to threshold edits and wallet changes, with no double deduction of frozen funds', async () => {
    const wrapper = render(user({ balance: 8, frozen_balance: 100 })); await flushPromises()
    expect(wrapper.get('[data-testid="balance-warning"]').text()).toContain('serviceNotices.lowTitle')
    expect(wrapper.text()).toContain('8.00'); expect(wrapper.text()).toContain('100.00')
    await wrapper.get('[data-testid="warning-threshold"]').setValue(5)
    expect(localStorage.getItem('account-insights:warning-threshold:7')).toBe('5')
    expect(wrapper.find('[data-testid="balance-warning"]').exists()).toBe(false)
    await wrapper.setProps({ profile: user({ balance: 3 }) }); await flushPromises()
    expect(wrapper.find('[data-testid="balance-warning"]').exists()).toBe(true)
    await wrapper.get('[data-testid="service-top-up"]').trigger('click'); await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith('/purchase?tab=recharge')
  })
  it('does not let a saved dismissal suppress zero available balance, even without FX', async () => {
    currencyRate.value = null
    localStorage.setItem('account-insights:warning-dismissed:7', '1')
    const wrapper = render(user({ balance: 0, frozen_balance: 50 })); await flushPromises()
    expect(wrapper.get('[data-testid="balance-warning"]').text()).toContain('serviceNotices.emptyTitle')
    expect(wrapper.text()).toContain('$0.00')
    expect(wrapper.text()).toContain('$50.00')
    await wrapper.setProps({ profile: user({ balance: 100 }) }); await flushPromises()
    expect(wrapper.find('[data-testid="balance-warning"]').exists()).toBe(false)
    expect(localStorage.getItem('account-insights:warning-dismissed:7')).toBeNull()
  })
  it('shows independent near/exhausted pools and disabled-overflow copy without inventing wallet evidence', async () => {
    mocks.store.currentSubscriptions = [sub(1, 80), sub(2, 100), sub(3, 10)]
    const wrapper = render(user({ balance_overflow_admin_allowed: false })); await flushPromises()
    expect(wrapper.findAll('[data-testid^="quota-notice-"]')).toHaveLength(2)
    expect(wrapper.get('[data-testid="overflow-policy"]').text()).toContain('serviceNotices.overflow.adminDisabled')
    expect(wrapper.find('[data-testid="wallet-evidence"]').exists()).toBe(false)
    await wrapper.setProps({ profile: user({ balance_overflow_enabled: false }) }); await flushPromises()
    expect(wrapper.get('[data-testid="overflow-policy"]').text()).toContain('serviceNotices.overflow.userDisabled')
    await wrapper.setProps({ profile: user({ id: 8 }) }); await flushPromises()
    expect(wrapper.findAll('[data-testid^="quota-notice-"]')).toHaveLength(0)
  })
  it('shows a real recent wallet charge, and clears its evidence on account change or API failure', async () => {
    mocks.usage.mockResolvedValue({ items: [{ id: 1, user_id: 7, billing_type: 0, subscription_id: null, actual_cost: 2, created_at: new Date().toISOString(), group_id: 5 }] })
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="wallet-evidence"]').text()).toContain('serviceNotices.walletEvidenceNote')
    mocks.usage.mockRejectedValue(new Error('offline'))
    await wrapper.setProps({ profile: user({ id: 8 }) }); await flushPromises()
    expect(wrapper.find('[data-testid="wallet-evidence"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="service-notices-unavailable"]').exists()).toBe(true)
  })
  it('suppresses stale quota claims and reports unknown evidence rather than treating a failure as zero quota', async () => {
    mocks.store.currentSubscriptions = [sub(1, 99)]
    mocks.store.lastFetchedAt = Date.now() - 7 * 60_000
    mocks.progress.mockRejectedValue(new Error('offline'))
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('[data-testid="quota-notice-1"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="service-notices-unavailable"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="wallet-evidence"]').exists()).toBe(false)
  })
  it('finds an earlier positive wallet charge behind the newest zero-cost row', async () => {
    mocks.usage.mockResolvedValue({ items: [
      { id: 2, user_id: 7, billing_type: 0, subscription_id: null, actual_cost: 0, created_at: new Date().toISOString() },
      { id: 1, user_id: 7, billing_type: 0, subscription_id: null, actual_cost: 2, created_at: new Date(Date.now() - 60_000).toISOString(), group_id: 5 }
    ] })
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="wallet-evidence"]').text()).toContain('serviceNotices.walletCharge')
    expect(mocks.usage).toHaveBeenCalledWith(expect.objectContaining({ page_size: 100 }), expect.anything())
  })
  it('continues past a full zero-cost page and reports an incomplete bounded scan honestly', async () => {
    const zeros = Array.from({ length: 100 }, (_, id) => ({ id, user_id: 7, billing_type: 0, subscription_id: null, actual_cost: 0, created_at: new Date().toISOString() }))
    mocks.usage.mockResolvedValueOnce({ items: zeros }).mockResolvedValueOnce({ items: [{ ...zeros[0], actual_cost: 2 }] })
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('[data-testid="wallet-evidence"]').exists()).toBe(true)
    expect(mocks.usage).toHaveBeenNthCalledWith(2, expect.objectContaining({ page: 2 }), expect.anything())
    mocks.usage.mockResolvedValue({ items: zeros })
    await wrapper.setProps({ profile: user({ id: 8 }) }); await flushPromises()
    expect(wrapper.find('[data-testid="wallet-evidence"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="service-notices-unavailable"]').exists()).toBe(true)
  })
})
