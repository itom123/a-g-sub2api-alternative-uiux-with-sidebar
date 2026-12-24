import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import QRCode from 'qrcode'
import PaymentQrCode from '../PaymentQrCode.vue'

// jsdom has no canvas: the drawing is stubbed, the size of the code is the library's own.
const { toCanvas } = vi.hoisted(() => ({ toCanvas: vi.fn() }))
vi.mock('qrcode', async (importActual) => {
  const actual = await importActual<{ default: typeof QRCode }>()
  return { default: { create: actual.default.create, toCanvas } }
})

describe('the wallet mark on a payment code', () => {
  it.each([20, 90, 200, 400])('covers whole modules, in the middle, whatever the code holds (%i letters)', async (length) => {
    const value = `https://pay.example.test/${'a'.repeat(length)}`
    const wrapper = mount(PaymentQrCode, { props: { value, method: 'alipay' } })
    await flushPromises()
    expect(toCanvas).toHaveBeenLastCalledWith(wrapper.get('canvas').element, value, { width: 240, margin: 2, errorCorrectionLevel: 'M' })

    const modules = QRCode.create(value, { errorCorrectionLevel: 'M' }).modules.size
    const pitch = 240 / (modules + 4)
    /** The module a pixel of the picture belongs to, as the library paints it. */
    const moduleAt = (pixel: number) => Math.floor((pixel - 2 * pitch) / pitch)
    const { left, top, width, height } = (wrapper.get('span').element as HTMLElement).style
    expect([top, height]).toEqual([left, width])
    const [start, end] = [parseInt(left), parseInt(left) + parseInt(width)]
    expect(end - start).toBeGreaterThan(30)
    expect(moduleAt(start)).toBe(moduleAt(start - 1) + 1)
    expect(moduleAt(end)).toBe(moduleAt(end - 1) + 1)
    expect(moduleAt(start) + moduleAt(end - 1)).toBe(modules - 1)
    // Error level M reads a code of which 15% is covered; the mark stays far below.
    expect(((end - start) / pitch / modules) ** 2).toBeLessThan(0.07)
    wrapper.unmount()
  })

  it('leaves the code alone when the way to pay has no mark of its own', async () => {
    const wrapper = mount(PaymentQrCode, { props: { value: 'https://pay.example.test', method: 'stripe' } })
    await flushPromises()
    expect(wrapper.find('img').exists()).toBe(false)
    wrapper.unmount()
  })
})
