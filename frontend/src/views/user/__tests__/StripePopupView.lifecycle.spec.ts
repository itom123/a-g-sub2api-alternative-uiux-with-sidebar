import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import StripePopupView from '../StripePopupView.vue'

const { loadStripe, confirmWechatPayPayment } = vi.hoisted(() => ({
  loadStripe: vi.fn(), confirmWechatPayPayment: vi.fn()
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { order_id: '42', method: 'wechat_pay' } }) }))
vi.mock('@stripe/stripe-js/pure', () => ({ loadStripe }))
vi.mock('@/api/client', () => ({ buildApiUrl: (path: string) => path }))
vi.mock('@/utils/device', () => ({ isMobileDevice: () => false }))

async function open() {
  const wrapper = mount(StripePopupView)
  window.dispatchEvent(new MessageEvent('message', {
    origin: window.location.origin,
    data: { type: 'STRIPE_POPUP_INIT', clientSecret: 'fixture', publishableKey: 'fixture' }
  }))
  await flushPromises()
  return wrapper
}

describe('payment popup lifetime', () => {
  const request = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.stubGlobal('fetch', request)
    vi.spyOn(window, 'close').mockImplementation(() => {})
    loadStripe.mockResolvedValue({ confirmWechatPayPayment })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  it('does not start a payment after leaving during library setup', async () => {
    let finish!: (client: object) => void
    loadStripe.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const wrapper = await open()
    wrapper.unmount()
    finish({ confirmWechatPayPayment })
    await flushPromises()
    expect(confirmWechatPayPayment).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start polling when the payment dialog resolves after navigation', async () => {
    let finish!: (value: object) => void
    confirmWechatPayPayment.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const wrapper = await open()
    expect(confirmWechatPayPayment).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    finish({})
    await flushPromises()
    await vi.advanceTimersByTimeAsync(6300)
    expect(request).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts a pending status read and ignores its late success', async () => {
    let finish!: (data: object) => void
    request.mockReturnValue(new Promise(resolve => { finish = resolve }))
    confirmWechatPayPayment.mockResolvedValue({})
    const wrapper = await open()
    await vi.advanceTimersByTimeAsync(6200)
    expect(request).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    finish({ ok: true, json: async () => ({ data: { status: 'PAID' } }) })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(2100)
    expect(window.close).not.toHaveBeenCalled()
    expect(request.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('keeps polling for a live payment and closes the popup once after success', async () => {
    confirmWechatPayPayment.mockResolvedValue({})
    const response = (status: string) => ({ ok: true, json: async () => ({ data: { status } }) })
    request.mockResolvedValueOnce(response('PENDING')).mockResolvedValueOnce(response('PAID'))
    const wrapper = await open()
    await vi.advanceTimersByTimeAsync(6500)
    expect(request).toHaveBeenCalledTimes(2)
    expect(window.close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(window.close).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([false, true])('closes a successful payment only while this popup is active (leave = %s)', async leave => {
    confirmWechatPayPayment.mockResolvedValue({ paymentIntent: { status: 'succeeded' } })
    const wrapper = await open()
    if (leave) wrapper.unmount()
    await vi.advanceTimersByTimeAsync(2001)
    expect(window.close).toHaveBeenCalledTimes(leave ? 0 : 1)
    if (!leave) wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
