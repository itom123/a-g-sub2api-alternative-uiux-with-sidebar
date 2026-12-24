import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccountCapacityCell from '@/components/account/AccountCapacityCell.vue'
import UserConcurrencyCell from '@/components/user/UserConcurrencyCell.vue'
import GroupCapacityBadge from '../GroupCapacityBadge.vue'
import CapacityReading from '../CapacityReading.vue'
import { currencyRate } from '@/utils/currency'
import type { Account } from '@/types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
afterEach(() => { currencyRate.value = null })

describe('Capacity readings', () => {
  it.each([
    [0, 0, undefined], [0, 10, undefined], [3, 10, undefined],
    [79, 100, undefined], [8, 10, 'warn'], [10, 10, 'crit'], [12, 10, 'crit'],
  ] as const)('shows the same tone in the user, group and account lists for %s / %s', (current, max, tone) => {
    const user = mount(UserConcurrencyCell, { props: { current, max } })
    const group = mount(GroupCapacityBadge, { props: {
      concurrencyUsed: current, concurrencyMax: max, rpmUsed: current, rpmMax: max, sessionsUsed: 0, sessionsMax: 0,
    } })
    const account = mount(AccountCapacityCell, { props: {
      account: { platform: 'openai', type: 'oauth', current_concurrency: current, concurrency: max } as Account,
    } })
    for (const component of [user, group, account]) {
      const cell = component.get('[data-capacity="concurrency"]')
      expect(cell.attributes('data-tone')).toBe(tone)
      expect(cell.text()).toContain('/ ' + max)
      component.unmount()
    }
  })

  it('keeps the actual stop thresholds for accounts with a reserve or sticky sessions', async () => {
    const account = {
      platform: 'anthropic', type: 'oauth', concurrency: 10,
      current_window_cost: 101, window_cost_limit: 100, window_cost_sticky_reserve: 4,
      base_rpm: 100, current_rpm: 105, rpm_sticky_buffer: 10, rpm_strategy: 'tiered',
    } as Account
    const cell = mount(AccountCapacityCell, { props: { account } })
    const tone = (kind: string) => cell.get('[data-capacity="' + kind + '"]').attributes('data-tone')
    expect(tone('windowCost')).toBe('warn')
    expect(tone('rpm')).toBe('warn')
    await cell.setProps({ account: { ...account, current_window_cost: 104, current_rpm: 110 } })
    expect(tone('windowCost')).toBe('crit')
    expect(tone('rpm')).toBe('crit')
    await cell.setProps({ account: { ...account, rpm_strategy: 'sticky_exempt', current_rpm: 200 } })
    expect(tone('rpm')).toBe('warn')
    cell.unmount()
  })

  it('shows the exact amounts when a long display amount is abbreviated', async () => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    const wrapper = mount(CapacityReading, {
      props: { current: 1234567.89, max: 5000000, kind: 'daily' },
      global: { stubs: { Teleport: true } },
    })
    expect(wrapper.text()).toContain('¥8.64M')
    await wrapper.get('.capacity-detail').trigger('focusin')
    const tip = wrapper.get('[role="tooltip"]')
    expect(tip.text()).toContain('¥8,641,975.23 / ¥35,000,000.00')
    wrapper.unmount()
  })

  it('abbreviates thousands, whose text carries a comma', () => {
    currencyRate.value = { cnyPerUsd: 7 } as typeof currencyRate.value
    const wrapper = mount(CapacityReading, { props: { current: 220.55, max: 1000, kind: 'total' } })
    expect(wrapper.text()).toContain('¥1.54K')
    expect(wrapper.text()).toContain('/ 7K')
    expect(wrapper.text()).not.toContain('NaN')
    wrapper.unmount()
  })

  it('does not invent amounts when the currency rate is unavailable', async () => {
    currencyRate.value = null
    const wrapper = mount(CapacityReading, { props: { current: 0, max: 3, kind: 'weekly' } })
    expect(wrapper.text()).toContain('—/ —')
    expect(wrapper.text()).not.toContain('¥')
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    await wrapper.vm.$nextTick()
    // The unit once; a limit of ten or more in whole yuan. The hint keeps the exact amounts.
    expect(wrapper.text()).toContain('¥0.00/ 21')
    wrapper.unmount()
  })
})
