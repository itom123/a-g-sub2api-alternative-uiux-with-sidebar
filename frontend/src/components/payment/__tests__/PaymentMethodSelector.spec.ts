import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import alipayIcon from '@/assets/icons/alipay.svg'
import paymentIcon from '@/assets/icons/payment.svg'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}))

describe('PaymentMethodSelector', () => {
  it('wraps large custom method collections without letting labels widen the selector', () => {
    const methods = Array.from({ length: 12 }, (_, index) => ({
      type: `custom_${index}`,
      display_name: `CUSTOM_PAYMENT_METHOD_${index}`,
      fee_rate: 0,
      available: true,
    }))

    const wrapper = mount(PaymentMethodSelector, {
      props: {
        selected: 'custom_0',
        methods,
      },
    })

    const grid = wrapper.get('[data-testid="payment-method-grid"]')
    // Twelve ways fill three rows of four equal rooms (.ag-rooms: minmax(0, 1fr)); none is left alone in a row.
    expect(grid.classes()).toContain('ag-rooms')
    expect(grid.attributes('style')).toContain('--ag-rooms: 4')

    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(methods.length)
    expect(buttons.every(button => button.classes().includes('min-w-0'))).toBe(true)
    expect(buttons.every((button, index) => button.attributes('title') === methods[index].display_name)).toBe(true)
    expect(wrapper.findAll('[data-testid="payment-method-label"]').every(label => label.classes().includes('truncate'))).toBe(true)
  })

  it('shows the configured display name for custom EasyPay methods', () => {
    const wrapper = mount(PaymentMethodSelector, {
      props: {
        selected: 'ldc',
        methods: [{ type: 'ldc', display_name: 'LDC Pay', fee_rate: 0, available: true }],
      },
    })

    expect(wrapper.text()).toContain('LDC Pay')
    expect(wrapper.text()).not.toContain('ldc')
    expect(wrapper.text()).not.toContain('payment.methods.ldc')
  })

  it('gives custom methods that contain built-in names the generic mark, selected or not', () => {
    const wrapper = mount(PaymentMethodSelector, {
      props: {
        selected: 'card_alipay',
        methods: [
          { type: 'card_alipay', display_name: 'Card Pay', fee_rate: 0, available: true },
          { type: 'alipay', fee_rate: 0, available: true },
        ],
      },
    })

    const button = (title: string) => wrapper.get(`button[title="${title}"]`)
    expect(button('Card Pay').attributes('aria-pressed')).toBe('true')
    expect(button('Card Pay').get('img').attributes('src')).toBe(paymentIcon)
    expect(button('alipay').attributes('aria-pressed')).toBe('false')
    expect(button('alipay').get('img').attributes('src')).toBe(alipayIcon)
  })

  it('selects an available method and leaves an unavailable one alone', async () => {
    const wrapper = mount(PaymentMethodSelector, {
      props: {
        selected: 'alipay',
        methods: [
          { type: 'alipay', fee_rate: 0, available: true },
          { type: 'wxpay', fee_rate: 0, available: true },
          { type: 'stripe', fee_rate: 3.4, available: false },
        ],
      },
    })
    const [, wxpay, stripe] = wrapper.findAll('button')
    await wxpay.trigger('click')
    await stripe.trigger('click')
    expect(stripe.attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('select')).toEqual([['wxpay']])
    // The fee is part of the choice as soon as one way has one.
    expect(wrapper.text()).toContain('payment.fee 3.4%')
    expect(wrapper.text()).toContain('payment.fee 0%')
  })

  it('names a single way without offering it as a choice', () => {
    const wrapper = mount(PaymentMethodSelector, {
      props: { selected: 'wxpay', methods: [{ type: 'wxpay', display_name: 'WeChat Pay', fee_rate: 0, available: true }] },
    })
    expect(wrapper.text()).toContain('WeChat Pay')
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
