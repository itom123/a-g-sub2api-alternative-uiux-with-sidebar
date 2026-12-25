import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/common'
import zh from '@/i18n/locales/zh/common'
import ApiStatus from '../ApiStatus.vue'
import type { Round } from '@/utils/apiStatus'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { get } }))

const NOW = Date.UTC(2026, 11, 25, 8, 4, 0)
const slot = Math.floor(NOW / 300_000)
/** An hour of rounds, oldest first; each letter is one: 2 good, 1 partly, 0 down, - not checked. */
const STATE = { 2: 'pass', 1: 'part', 0: 'fail', '-': 'unknown' } as const
const hour = (marks: string): Round[] => [...marks].map((mark, i) => {
  const state = STATE[mark as keyof typeof STATE]
  return { at: (slot - 11 + i) * 300 + (mark === '-' ? 0 : 61), state, ...(state === 'pass' || state === 'part' ? { ms: 612 } : {}) }
})
const full = '2'.repeat(12)
const none = '-'.repeat(12)
const rounds = { JP: hour('-----------2'), SG: hour('22222222221-'), NL: hour('2222-2202222') }
function payload(rows: Record<string, unknown> = rounds, age = 0) {
  return { data: { rounds: rows, checked_at: Math.floor(NOW / 1000) - age } }
}
function render(locale = 'en') {
  const i18n = createI18n({ legacy: false, locale, messages: { en, zh } })
  return mount(ApiStatus, { attachTo: document.body, global: { plugins: [i18n] } })
}

beforeEach(() => {
  get.mockReset()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('API status', () => {
  it('says a code, twelve rounds and one word: no time and no count', async () => {
    get.mockResolvedValue({ data: { ...payload().data, debug: 'private detail' } })
    const wrapper = render()
    await flushPromises()
    expect(get).toHaveBeenCalledWith('/user/api-status', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(wrapper.html()).not.toContain('private detail')
    const rows = wrapper.findAll('tbody tr')
    // The newest slot of SG has no answer yet: the word is that of the round before it.
    expect(rows.map((row) => row.text())).toEqual(['NLPass', 'SGPartial', 'JPPass'])
    expect(wrapper.text()).not.toMatch(/\d{1,2}:\d{2}|\d+\/\d+/)
    const states = rows[0]!.findAll('.status-cell').map((cell) => cell.attributes('data-state'))
    expect(states).toEqual(['ok', 'ok', 'ok', 'ok', 'none', 'ok', 'ok', 'bad', 'ok', 'ok', 'ok', 'ok'])
    expect(rows[1]!.findAll('.status-cell')[10]!.attributes('data-state')).toBe('warn')
    expect(rows[0]!.get('[role=img]').attributes('aria-label')).toBe('Last hour in five-minute checks: 10 good, 1 with problems')
    wrapper.unmount()
  })

  it('tells when and how a round was checked under the pointer, and under a finger that slides', async () => {
    get.mockResolvedValue(payload())
    const point = async (index: number) => {
      const wrapper = render()
      await flushPromises()
      await wrapper.findAll('tbody tr')[1]!.findAll('.status-cell')[index]!.trigger('pointerover')
      await flushPromises()
      const text = [...document.querySelectorAll('.status-cell-panel span')].map((line) => line.textContent)
      wrapper.unmount()
      return text
    }
    const time = new Date((slot - 1) * 300_000 + 61_000).toTimeString().slice(0, 8)
    expect(await point(10)).toEqual([time, 'Unreachable for some networks', '612 ms response'])
    expect((await point(11))[1]).toBe('Not checked')
    // A finger reads the cell it lies on, and what it chose stays after it has gone (StatusCells.vue).
    const wrapper = render()
    await flushPromises()
    const strip = wrapper.findAll('.status-cells')[1]!
    strip.findAll('.status-cell').forEach((cell, index) => { cell.element.getBoundingClientRect = () => new DOMRect(index * 10, 0, 8, 12) })
    for (const type of ['pointerdown', 'pointerleave']) strip.element.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { pointerType: 'touch', clientX: 104 }))
    await flushPromises()
    expect(document.querySelector('.status-cell-panel')?.textContent).toContain(time)
    wrapper.unmount()
  })

  // Owner, 25 December 2026.
  it('never says from how many places it is checked', () => {
    for (const texts of [en.nav.apiStatus, zh.nav.apiStatus]) expect(JSON.stringify(texts)).not.toMatch(/\{ok\}|\{of\}|\{total\}|\btwo\b|\bboth\b|两个/)
  })

  it('is one row that shows and hides the others, and nothing more', async () => {
    get.mockResolvedValue(payload())
    const wrapper = render()
    await flushPromises()
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.find('canvas').exists()).toBe(false)
    const head = wrapper.get('.ag-api-head')
    expect(head.attributes('aria-expanded')).toBe('true')
    await head.trigger('click')
    expect(head.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('table').isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('removes the standby and shows only SG and JP while the active route is unknown', async () => {
    get.mockResolvedValueOnce(payload())
      .mockResolvedValueOnce(payload({ SG: hour(full), JP: hour(none) }))
      .mockResolvedValueOnce(payload({ SG: hour(full), US: hour(full), JP: hour(none) }))
    const wrapper = render()
    const codes = () => wrapper.findAll('tbody th').map((cell) => cell.text())
    await flushPromises()
    expect(codes()).toEqual(['NL', 'SG', 'JP'])
    await vi.advanceTimersByTimeAsync(30000)
    expect(codes()).toEqual(['SG', 'JP'])
    await vi.advanceTimersByTimeAsync(30000)
    expect(codes()).toEqual(['US', 'SG', 'JP'])
    wrapper.unmount()
  })

  it('expires old checks between polls and recovers without reloading', async () => {
    get.mockResolvedValueOnce(payload(rounds, 715)).mockResolvedValueOnce(payload()).mockRejectedValue(new Error())
    const wrapper = render('zh')
    const words = () => wrapper.findAll('tbody td:last-child').map((cell) => cell.text())
    await flushPromises()
    expect(words()).toEqual(['正常', '部分异常', '正常'])
    await vi.advanceTimersByTimeAsync(5500)
    expect(words()).toEqual(['暂无', '暂无'])
    await vi.advanceTimersByTimeAsync(24500)
    expect(words()).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(30000)
    expect(words()).toEqual(['暂无', '暂无'])
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('hides stale, absent and malformed responses', async () => {
    for (const result of [payload(rounds, 720), payload(rounds, -60), payload({ SG: hour(full) }), payload({ ...rounds, US: hour(full) }),
      payload({ ...rounds, private: hour(full) }), payload({ ...rounds, NL: 'private' }), payload({ ...rounds, NL: hour('2') }),
      payload({ ...rounds, NL: hour(full).map((round) => ({ ...round, state: 'fine' })) }), { data: null }]) {
      get.mockResolvedValueOnce(result)
      const wrapper = render()
      await flushPromises()
      expect(wrapper.findAll('td[data-state="unknown"]')).toHaveLength(2)
      expect(wrapper.findAll('tbody th').map((cell) => cell.text())).toEqual(['SG', 'JP'])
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
    expect(get.mock.calls[0]![1].signal.aborted).toBe(true)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
