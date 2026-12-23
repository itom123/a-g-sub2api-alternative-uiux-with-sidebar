import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { currencyRate } from '@/utils/currency'
import QuotaReading from '../QuotaReading.vue'

afterEach(() => { currencyRate.value = null })

describe('QuotaReading', () => {
  it.each([
    [0, 0, undefined], [79.9, 79.9, undefined], [80, 80, 'warn'], [100, 100, 'crit'], [120, 100, 'crit']
  ] as const)('shows the full amount and bounds the meter for %s', (used, share, tone) => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    const wrapper = mount(QuotaReading, { props: { label: '月限额', limit: 100, used, reset: '5h' } })
    expect(wrapper.attributes('data-tone')).toBe(tone)
    const meter = wrapper.get('[role="meter"]')
    expect(meter.attributes('aria-label')).toBe('月限额')
    expect(Number(meter.attributes('aria-valuenow'))).toBeCloseTo(share)
    expect(meter.attributes('aria-valuetext')).toBe(`¥${(used * 7).toFixed(2)} / ¥700.00`)
    expect(wrapper.get('.ag-quota-reset').text()).toContain('5h')
  })

  it('distinguishes a missing reading from zero and handles a missing currency rate', async () => {
    currencyRate.value = null
    const wrapper = mount(QuotaReading, { props: { label: 'Quota', limit: 20, used: NaN } })
    expect(wrapper.find('[role="meter"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('—')
    await wrapper.setProps({ used: 0 })
    expect(wrapper.get('[role="meter"]').attributes('aria-valuetext')).toBe('$0.00 / $20.00')
    await wrapper.setProps({ limit: 0 })
    expect(wrapper.find('.ag-meter').exists()).toBe(false)
  })
})
