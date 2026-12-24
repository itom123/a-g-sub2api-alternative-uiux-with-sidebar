import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { answerAction } from '@/__tests__/answerAction'
import GatewayEnrollment from './GatewayEnrollment.vue'
import {
  createOpenClawGatewayEnrollment, getOpenClawGatewayEnrollment,
  updateOpenClawGatewayDevice, type OpenClawGatewayEnrollment
} from '@/api/openclaw'

vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/api/openclaw', () => ({
  createOpenClawGatewayEnrollment: vi.fn(),
  getOpenClawGatewayEnrollment: vi.fn(),
  updateOpenClawGatewayDevice: vi.fn(),
  cancelOpenClawGatewayEnrollment: vi.fn()
}))

const device = { request_id: 'initial', device_id: 'phone', roles: ['operator'], scopes: ['read'] }
function request(ttl = 8000): OpenClawGatewayEnrollment {
  return {
    id: 'demo', client: 'ios', state: 'awaiting_approval', gateway_url: 'https://example.invalid',
    created_at: new Date().toISOString(), expires_at: new Date(Date.now() + ttl).toISOString(),
    device, setup_code: 'demo'
  }
}
const mountView = () => mount(GatewayEnrollment, { props: { instanceId: 47 } })
async function startReview(ttl?: number) {
  vi.mocked(createOpenClawGatewayEnrollment).mockResolvedValueOnce(request(ttl))
  const wrapper = mountView()
  await wrapper.get('button').trigger('click')
  await flushPromises()
  await wrapper.findAll('button').find(b => b.text() === 'connections.gatewayDevices.approve')!.trigger('click')
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  return wrapper
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.resetAllMocks()
  vi.mocked(getOpenClawGatewayEnrollment).mockResolvedValue(request())
})
afterEach(() => { vi.useRealTimers() })

describe('device enrollment confirmation', () => {
  it('keeps a matching review open while polling and sends the selected device once', async () => {
    const wrapper = await startReview()
    await vi.advanceTimersByTimeAsync(2100)
    await answerAction(wrapper)
    expect(updateOpenClawGatewayDevice).toHaveBeenCalledTimes(1)
    expect(updateOpenClawGatewayDevice).toHaveBeenCalledWith(47, 'approve', { deviceId: 'phone', requestId: 'initial' })
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([{ request_id: 'second' }, { device_id: 'new' }, { scopes: ['write'] }])('withdraws consent on a changed request %o', async change => {
    const wrapper = await startReview()
    vi.mocked(getOpenClawGatewayEnrollment).mockResolvedValue({ ...request(), device: { ...device, ...change } })
    await vi.advanceTimersByTimeAsync(2100)
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(wrapper.get('[role="alert"]').text()).toContain('reviewChanged')
    expect(updateOpenClawGatewayDevice).not.toHaveBeenCalled()
  })

  it('closes a timed out review and stops both timers', async () => {
    await startReview(900)
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(updateOpenClawGatewayDevice).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives a phone a code to scan and a Mac the code to paste', async () => {
    const show = async (client: 'ios' | 'macos') => {
      vi.mocked(createOpenClawGatewayEnrollment).mockResolvedValueOnce({ ...request(), client, state: 'created', device: undefined, setup_code: 'setup-' + client })
      const wrapper = mountView()
      await wrapper.findAll('button')[client === 'ios' ? 0 : 1].trigger('click')
      await flushPromises()
      return wrapper
    }
    const phone = await show('ios')
    expect(phone.get('canvas').attributes('style')).toBeUndefined()
    expect(phone.get('details').text()).toContain('setup-ios')
    expect(phone.text()).toContain('nativeOnlyHint')
    const mac = await show('macos')
    expect(mac.get('canvas').attributes('style')).toContain('display: none')
    expect(mac.get('[data-testid="enrollment-setup-code"]').text()).toBe('setup-macos')
    expect(mac.text()).not.toContain('nativeOnlyHint')
  })

  it('counts no time for a pairing that was cancelled, and offers the next one in the same place', async () => {
    vi.mocked(createOpenClawGatewayEnrollment).mockResolvedValueOnce({ ...request(60000), state: 'created', device: undefined })
    const wrapper = mountView()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    const names = () => wrapper.findAll('.ag-floor').map(floor => floor.findAll('button').map(button => button.text().split('.').pop()))
    expect(wrapper.text()).toContain('gatewayEnrollment.countdown')
    expect(names()).toEqual([['cancel']])
    await wrapper.get('.ag-floor button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('gatewayEnrollment.state.cancelled')
    expect(wrapper.text()).not.toContain('gatewayEnrollment.countdown')
    expect(names()).toEqual([['iphone', 'macos']])
  })

  it('runs no clock at rest and starts no poll if a new request finishes after navigation', async () => {
    let resolve!: (value: OpenClawGatewayEnrollment) => void
    vi.mocked(createOpenClawGatewayEnrollment).mockReturnValueOnce(new Promise(r => { resolve = r }))
    const wrapper = mountView()
    expect(vi.getTimerCount()).toBe(0)
    await wrapper.get('button').trigger('click')
    wrapper.unmount()
    resolve(request())
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
  })
})
