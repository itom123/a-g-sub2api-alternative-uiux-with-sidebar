import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/common'
import landing from '@/i18n/locales/en/landing'
import type { Round } from '@/utils/apiStatus'
import LiveStatus from '../LiveStatus.vue'
import type { GlobePlan } from '../networkGlobe'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { get } }))
vi.mock('../NetworkGlobe.vue', () => ({ default: { name: 'NetworkGlobe', props: ['plan'], template: '<canvas />' } }))

/** An hour of rounds, oldest first: 2 good, 1 partly, 0 down, - not checked. */
const STATE = { 2: 'pass', 1: 'part', 0: 'fail', '-': 'unknown' } as const
const hour = (marks: string): Round[] => [...marks].map((mark, i) => {
  const state = STATE[mark as keyof typeof STATE]
  return { at: (Math.floor(Date.now() / 300_000) - 11 + i) * 300 + 61, state, ...(state === 'pass' || state === 'part' ? { ms: 612 } : {}) }
})
const full = '2'.repeat(12)
const answer = (rounds: Record<string, Round[]>) => get.mockResolvedValue({ data: { checked_at: Math.floor(Date.now() / 1000), rounds } })
async function render() {
  const wrapper = mount(LiveStatus, { props: { titleId: 'title' }, global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en: { ...en, ...landing } } })] } })
  await flushPromises()
  return wrapper
}
const planOf = (wrapper: Awaited<ReturnType<typeof render>>) => wrapper.findComponent({ name: 'NetworkGlobe' }).props('plan') as GlobePlan

beforeEach(() => { get.mockReset(); vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible') })
afterEach(() => { vi.restoreAllMocks() })

describe('the live landing page', () => {
  it('says in the headline all good, all down, or something between', async () => {
    for (const [nl, sg, jp, words] of [['2', '2', '2', 'API is healthy'], ['2', '2', '0', 'API partly disrupted'], ['2', '1', '2', 'API partly disrupted'], ['0', '0', '0', 'API disrupted'], ['0', '-', '0', 'API disrupted'], ['2', '-', '2', 'API data incomplete']] as const) {
      const row = (last: string) => hour(last.repeat(12))
      answer({ NL: row(nl), SG: row(sg), JP: row(jp) })
      const wrapper = await render()
      expect(wrapper.get('h1').text(), nl + sg + jp).toBe(words)
      expect(wrapper.get('h1').attributes('role')).toBeUndefined()
      wrapper.unmount()
    }
  })

  it('draws every line in the colour of its entry', async () => {
    answer({ NL: hour('222222222221'), SG: hour(full), JP: hour('222222222200') })
    const wrapper = await render()
    const plan = planOf(wrapper)
    expect(plan.cities.map((city) => [city.code, city.tone])).toEqual([['UK', undefined], ['NL', 'warn'], ['SG', undefined], ['JP', 'crit']])
    expect(plan.lines).toEqual([['UK', 'NL'], ['UK', 'SG'], ['UK', 'JP']])
    expect(JSON.stringify(plan)).not.toMatch(/\d+\.\d+\.\d+\.\d+|https?:|getag/)
    wrapper.unmount()
  })

  it('never calls it healthy without data', async () => {
    get.mockResolvedValue({ data: null })
    const wrapper = await render()
    expect(wrapper.get('h1').text()).toBe('API data incomplete')
    expect(planOf(wrapper).cities.slice(1).every((city) => city.tone === 'off')).toBe(true)
    wrapper.unmount()
  })

  it('reads one moment in all rooms: the newest, the pointed, the pressed and by the arrow keys', async () => {
    answer({ NL: hour('022222222222'), SG: hour('122222222222'), JP: hour(full) })
    const wrapper = await render()
    const say = () => ['NL', 'SG', 'JP'].map((id) => wrapper.get(`[data-entry="${id}"] p span`).text())
    const time = () => wrapper.get('[data-testid="live-time"]').text()
    const spoken = () => wrapper.get('[aria-live]').text()
    expect(say()).toEqual(['Reachable', 'Reachable', 'Reachable'])
    const newest = time()
    const cells = wrapper.findAll('[data-entry="JP"] .status-cell')
    await cells[0]!.trigger('pointerover')
    expect(say()).toEqual(['Unreachable', 'Unreachable for some networks', 'Reachable'])
    expect(time()).not.toBe(newest)
    expect(spoken()).toBe('')
    const rooms = wrapper.get('[data-testid="live-status"]')
    await rooms.trigger('keydown', { key: 'ArrowRight' })
    expect(say()).toEqual(['Reachable', 'Reachable', 'Reachable'])
    await rooms.trigger('keydown', { key: 'ArrowLeft' })
    expect(spoken()).toMatch(/^\d{2}:\d{2}, NL Fail, SG Partial, JP Pass$/)
    await cells[11]!.trigger('click')
    expect(time()).toBe(newest)
    wrapper.unmount()
  })

  it('opens with every place in sight, with the Dutch and with the American entry', async () => {
    const at = (lat: number, lon: number) => { const [a, b] = [lat * Math.PI / 180, lon * Math.PI / 180]; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)] as const }
    for (const code of ['NL', 'US']) {
      answer({ SG: hour(full), JP: hour(full), [code]: hour(full) })
      const wrapper = await render()
      const { cities, front } = planOf(wrapper)
      expect(cities).toHaveLength(4)
      const eye = at(front!.lat, front!.lon)
      for (const city of cities) {
        const place = at(city.lat, city.lon)
        // 0.26 is where a mark and its name are drawn in full (networkGlobe.ts).
        expect(eye[0] * place[0] + eye[1] * place[1] + eye[2] * place[2], `${code} ${city.code}`).toBeGreaterThan(0.26)
      }
      wrapper.unmount()
    }
  })
})
