import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import type { PaymentOrder } from '@/types/payment'
import { currencyRate } from '@/utils/currency'
import AdminRefundDialog from '../AdminRefundDialog.vue'

vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

async function openRefund(overrides: Partial<PaymentOrder> = {}) {
  const order: PaymentOrder = {
    id: 1, user_id: 10, amount: 100, pay_amount: 100, fee_rate: 0,
    payment_type: 'stripe', out_trade_no: 'order-1', status: 'COMPLETED',
    order_type: 'balance', created_at: '2026-09-01', expires_at: '2026-09-02',
    refund_amount: 0, ...overrides
  }
  const wrapper = mount(AdminRefundDialog, {
    props: { show: false, order, userBalance: 50 },
    global: { stubs: { BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' } } }
  })
  await wrapper.setProps({ show: true })
  return wrapper
}

const warning = 'payment.admin.insufficientBalance'

describe('refund balance warning', () => {
  it('keeps the exact ledger credit when the full CNY refund is displayed or re-entered', async () => {
    currencyRate.value = { ...currencyRate.value!, cnyPerUsd: 6.70376 }
    const credit = 14.9170107
    const wrapper = await openRefund({ amount: credit, refund_amount: credit, status: 'REFUND_REQUESTED' })
    const field = wrapper.get('input[type="number"]')
    const input = field.element as HTMLInputElement
    expect(input.valueAsNumber).toBe(Number((credit * 6.70376).toFixed(2)))
    expect(input.checkValidity()).toBe(true)
    const full = input.value
    await field.setValue('20')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')?.[0]?.[0]).toMatchObject({ amount: 20 / 6.70376 })
    await field.setValue(full)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')?.[1]?.[0]).toMatchObject({ amount: credit })
  })

  it('compares the available balance with the edited refund amount', async () => {
    const wrapper = await openRefund()
    expect(wrapper.text()).toContain(warning)
    await wrapper.get('input[type="number"]').setValue('20')
    expect(wrapper.text()).not.toContain(warning)
    await wrapper.get('input[type="number"]').setValue('75')
    expect(wrapper.text()).toContain(warning)
  })

  it('does not warn when the balance exactly covers the refund', async () => {
    const wrapper = await openRefund()
    await wrapper.get('input[type="number"]').setValue('50')
    expect(wrapper.text()).not.toContain(warning)
  })

  it('uses the remaining amount for an already partially refunded order', async () => {
    const wrapper = await openRefund({ status: 'PARTIALLY_REFUNDED', refund_amount: 80 })
    expect((wrapper.get('input[type="number"]').element as HTMLInputElement).value).toBe('20')
    expect(wrapper.text()).not.toContain(warning)
  })

  it('keeps the warning hidden when balance deduction is disabled', async () => {
    const wrapper = await openRefund()
    await wrapper.get('#deduct-balance').trigger('click')
    expect(wrapper.get('#deduct-balance').attributes('aria-checked')).toBe('false')
    expect(wrapper.text()).toContain('payment.admin.noDeduction')
    expect(wrapper.text()).not.toContain(warning)
  })
})

describe('a refund the gateway asks about', () => {
  it('brings the question into view and waits for its switch', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const wrapper = await openRefund()
    await wrapper.get('textarea').setValue('Paid twice')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(scrollIntoView).not.toHaveBeenCalled()

    await wrapper.setProps({ requireForce: true, warning: 'Part of the balance is spent' })
    await nextTick()
    expect(wrapper.get('[role="alert"]').text()).toBe('Part of the balance is spent')
    expect(scrollIntoView.mock.instances[0]).toBe(wrapper.get('#force-refund').element.closest('.refund-source'))
    expect(wrapper.get('.btn-danger').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toHaveLength(1)

    await wrapper.get('#force-refund').trigger('click')
    expect(wrapper.get('.btn-danger').attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')?.[1]?.[0]).toMatchObject({ reason: 'Paid twice', force: true })
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })
})
