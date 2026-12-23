import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/common'
import zh from '@/i18n/locales/zh/common'
import ApiStatus from '../ApiStatus.vue'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { get } }))

const full = '1'.repeat(60)
const none = '-'.repeat(60)
const checks = { JP: none.slice(1) + '1', SG: full.slice(1) + '0', NL: full }
function payload(rows: Record<string, string> = checks, age = 0) {
  return { data: { checks: rows, checked_at: Math.floor(Date.now() / 1000) - age } }
}
function render(locale = 'en') {
  const i18n = createI18n({ legacy: false, locale, messages: { en, zh } })
  return mount(ApiStatus, { global: { plugins: [i18n] } })
}
beforeEach(() => {
  get.mockReset()
  vi.useFakeTimers()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('API status', () => {
  it('shows the active code before SG and JP and separates the current result from the last hour', async () => {
    get.mockResolvedValue({ data: { ...payload().data, debug: 'private detail' } })
    const wrapper = render()
    await flushPromises()
    expect(get).toHaveBeenCalledWith('/user/api-status', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(wrapper.html()).not.toContain('private detail')
    const rows = wrapper.findAll('tbody tr')
    expect(rows.map(row => row.text())).toEqual(['NL60/60Pass', 'SG59/60Fail', 'JP1/1Pass'])
    expect(rows[0].findAll('i[data-state="pass"]')).toHaveLength(12)
    expect(rows[1].findAll('i[data-state="fail"]')).toHaveLength(1)
    expect(rows[2].findAll('i[data-state="unknown"]')).toHaveLength(11)
    expect(rows[2].get('i[data-state="pass"]').attributes('style')).toContain('20%')
    wrapper.unmount()
  })

  it('removes the standby and shows only SG and JP while the active route is unknown', async () => {
    get.mockResolvedValueOnce(payload())
      .mockResolvedValueOnce(payload({ SG: full, JP: none }))
      .mockResolvedValueOnce(payload({ SG: full, US: full, JP: none }))
    const wrapper = render()
    const codes = () => wrapper.findAll('tbody th').map(cell => cell.text())
    await flushPromises()
    expect(codes()).toEqual(['NL', 'SG', 'JP'])
    await vi.advanceTimersByTimeAsync(30000)
    expect(codes()).toEqual(['SG', 'JP'])
    await vi.advanceTimersByTimeAsync(30000)
    expect(codes()).toEqual(['US', 'SG', 'JP'])
    wrapper.unmount()
  })

  it('expires old checks between polls and recovers without reloading', async () => {
    get.mockResolvedValueOnce(payload(checks, 145)).mockResolvedValueOnce(payload()).mockRejectedValue(new Error())
    const wrapper = render('zh')
    await flushPromises()
    expect(wrapper.text()).toContain('正常')
    await vi.advanceTimersByTimeAsync(5500)
    expect(wrapper.text()).toContain('暂无数据')
    await vi.advanceTimersByTimeAsync(24500)
    expect(wrapper.text()).toContain('正常')
    await vi.advanceTimersByTimeAsync(30000)
    expect(wrapper.text()).toContain('暂无数据')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('hides stale, absent and malformed responses', async () => {
    for (const result of [payload(checks, 150), payload(checks, -60), payload({ SG: full }),
      payload({ ...checks, US: full }), payload({ ...checks, private: full }),
      payload({ ...checks, NL: 'private' }), { data: null }]) {
      get.mockResolvedValueOnce(result)
      const wrapper = render()
      await flushPromises()
      expect(wrapper.text()).toContain('No data')
      expect(wrapper.findAll('td[data-state="unknown"]')).toHaveLength(2)
      expect(wrapper.findAll('tbody th').map(cell => cell.text())).toEqual(['SG', 'JP'])
      expect(wrapper.html()).not.toContain('private')
      wrapper.unmount()
    }
  })

  it('stops requests on hide and retrieves a fresh sample on return', async () => {
    get.mockResolvedValue(payload())
    const wrapper = render()
    await flushPromises()
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    visibility.mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(90000)
    expect(get).toHaveBeenCalledTimes(1)
    expect(get.mock.calls[0][1].signal.aborted).toBe(true)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
