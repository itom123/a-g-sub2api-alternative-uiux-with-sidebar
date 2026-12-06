import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/misc'
import zh from '@/i18n/locales/zh/misc'
import type { SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'
import SubscriptionQuotaProgress from '../SubscriptionQuotaProgress.vue'

enableAutoUnmount(afterEach)
const quota = (overrides: Partial<SubscriptionQuotaWindow> = {}): SubscriptionQuotaWindow => ({
  period: 'weekly', state: 'finite', oneTime: false, used: 50, limit: 100,
  remaining: 50, usagePercentage: 50, ...overrides
})
function render(window = quota(), locale = 'en') {
  return mount(SubscriptionQuotaProgress, { props: { window }, global: {
    plugins: [createI18n({ legacy: false, locale, messages: { en, zh } })]
  } })
}

describe('weekly subscription progress', () => {
  it.each([0, 50, 100, 125])('shows true %s percent usage with bounded fill and accessible values', (used) => {
    const wrapper = render(quota({ used }))
    expect(wrapper.text()).toBe(`${used}% used`)
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe(String(Math.min(used, 100)))
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuetext')).toContain(`${used}% used`)
    expect(wrapper.get('.subscription-quota-progress__fill').attributes('style')).toBe(`width: ${Math.min(used, 100)}%;`)
  })
  it.each([
    { state: 'unknown', used: null }, { state: 'unlimited', limit: null },
    { limit: 0 }, { used: -1 }, { used: NaN }, { limit: Infinity }, { period: 'daily' }, { period: 'monthly' }
  ] as Partial<SubscriptionQuotaWindow>[])('does not invent a determinate value for %j', (invalid) => {
    expect(render(quota(invalid)).find('[role="progressbar"]').exists()).toBe(false)
  })
  it('updates immediately to zero after a weekly reset', async () => {
    const wrapper = render()
    await wrapper.setProps({ window: quota({ used: 0 }) })
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    expect(wrapper.text()).toBe('0% used')
  })
  it.each([[50, undefined], [79.9, undefined], [80, 'warn'], [99, 'warn'], [100, 'crit'], [125, 'crit']] as const)(
    'colours only the fill by how much is used: %s%% reads %s', (used, tone) => {
      expect(render(quota({ used })).get('[role="progressbar"]').attributes('data-tone')).toBe(tone)
    })
  it('can leave its label to the row around it', () => {
    const wrapper = mount(SubscriptionQuotaProgress, { props: { window: quota(), hideLabel: true }, global: {
      plugins: [createI18n({ legacy: false, locale: 'en', messages: { en, zh } })]
    } })
    expect(wrapper.find('.subscription-quota-progress__label').exists()).toBe(false)
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuetext')).toContain('50% used')
  })
  it('uses the current locale and retains useful fractional usage', () => {
    const wrapper = render(quota({ used: 1, limit: 3 }), 'zh')
    expect(wrapper.text()).toBe('已用 33.3%')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-label')).toBe('周额度使用进度')
  })
})
