import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/misc'
import SubscriptionsView from '../SubscriptionsView.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/subscriptions', () => ({ default: { getMySubscriptions: vi.fn().mockResolvedValue([{
  id: 1, group_id: 2, status: 'active', starts_at: '2026-01-01', expires_at: '2099-01-01',
  daily_usage_usd: 0, weekly_usage_usd: 3, monthly_usage_usd: 5,
  group: { name: 'Pool', daily_limit_usd: 10, weekly_limit_usd: 30, monthly_limit_usd: 120,
    description: 'no daily quota cap; weekly/monthly quota CNY 210/840, shared.' },
}]) } }))
enableAutoUnmount(afterEach)

describe('subscription details quota presentation', () => {
  it('shows the weekly allowance and omits daily, monthly and unlimited placeholders', async () => {
    const wrapper = mount(SubscriptionsView, { global: {
      plugins: [createPinia(), createI18n({ legacy: false, locale: 'en', messages: { en } })],
      stubs: { AppLayout: { template: '<div><slot /></div>' }, SubscriptionBalanceOverflowCard: true },
    } })
    await flushPromises()
    expect(wrapper.text()).toContain('Weekly')
    expect(wrapper.text()).not.toContain('Daily')
    expect(wrapper.text()).not.toContain('Monthly')
    expect(wrapper.text()).not.toContain('Unlimited')
    expect(wrapper.text()).toContain('weekly quota CNY 210, shared.')
    expect(wrapper.text()).not.toContain('840')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('10')
    expect(wrapper.get('[role="progressbar"]').text()).toBe('10% used')
  })

  it('says that a subscription ran out although the server still calls it active, and sizes all figures alike', async () => {
    const { default: api } = await import('@/api/subscriptions')
    const base = { group_id: 2, status: 'active', starts_at: '2026-01-01', daily_usage_usd: 0, weekly_usage_usd: 1500, monthly_usage_usd: 0 }
    vi.mocked(api.getMySubscriptions).mockResolvedValueOnce([
      { ...base, id: 1, expires_at: '2020-01-01T00:00:00Z', group: { name: 'Large', weekly_limit_usd: 5000 } },
      { ...base, id: 2, expires_at: null, group: { name: 'Open', weekly_limit_usd: null } },
    ] as never)
    const wrapper = mount(SubscriptionsView, { global: {
      plugins: [createPinia(), createI18n({ legacy: false, locale: 'en', messages: { en } })],
      stubs: { AppLayout: { template: '<div><slot /></div>' }, SubscriptionBalanceOverflowCard: true },
    } })
    await flushPromises()
    expect(wrapper.text()).toContain('Expired (')
    const figures = wrapper.findAll('.plan-room-figure > strong').map(figure => figure.element as HTMLElement)
    expect(figures.map(figure => figure.textContent)).toEqual(['¥1,500.00 / ¥5,000.00', expect.any(String)])
    expect(figures.map(figure => figure.style.getPropertyValue('--ag-digits'))).toEqual(['21', '21'])
  })
})
