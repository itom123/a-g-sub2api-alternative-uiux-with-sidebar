import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import type { TownAtlasReply } from '@/api/townAtlas'
import type { AtlasRoute } from '../atlasContract'
import WorldAtlasLive from '../WorldAtlasLive.vue'

const api = vi.hoisted(() => ({ atlas: vi.fn(), route: vi.fn() }))
vi.mock('@/api/townAtlas', () => ({ getWorldAtlas: api.atlas, getWorldRoute: api.route }))
const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
let wrapper: VueWrapper | undefined
const fixture = (): TownAtlasReply => ({ enabled: true, ready: true, weather: 'rain', day: 123,
  atlas: { provenance: 'live', generator: { id: 'ag-world-1', version: 1 }, size: 12, unit: 'cell',
    terrain: Array(144).fill('plain'), elevation: Array(144).fill(.4), roads: [[[2, 2], [3, 2]]], rivers: [],
    counties: [{ id: 'legacy', name: 'Test county', origin: [0, 0], size: 12, legacy: true }],
    towns: [{ id: 'mine', name: 'Home', tier: 0, condition: 'thriving', at: [2, 2], county: 'legacy', mine: true },
      { id: 'near', name: 'Nearby', tier: 1, condition: 'thriving', at: [3, 2], county: 'legacy' },
      { id: 'far', name: 'Faraway', tier: 1, condition: 'hungry', at: [9, 8], county: 'legacy' }],
    deposits: [{ id: 'own', kind: 'grain', knowledge: 'surveyed', at: [2, 3], band: 'small' },
      { id: 'known', kind: 'iron', knowledge: 'traded', area: { at: [8, 8], radius: 4 }, band: ['medium', 'rich'] }],
  },
})
const journey = (to: string): AtlasRoute => ({ from: 'mine', to, model: 'ag-cart-1', weather: 'rain', hours: 2.5, distance: 1, cells: [[2, 2], [3, 2]] })
const render = (admin = false) => (wrapper = mount(WorldAtlasLive, { props: { admin }, global: { plugins: [i18n] } }))
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  api.atlas.mockResolvedValue(fixture()); api.route.mockImplementation(async (id: string) => journey(id))
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers() })

describe('persisted live world', () => {
  it('distinguishes disabled data from a world awaiting its first normal region tick', async () => {
    api.atlas.mockResolvedValue({ enabled: false, ready: false, weather: 'clear', day: 123 })
    const w = render(); await flushPromises()
    expect(w.get('[role="status"]').text()).toBe('地区地图当前未开放。')
    expect(w.find('.ag-region-board').exists()).toBe(false)
  })
  it('waits for the server and never substitutes the review prototype', async () => {
    api.atlas.mockResolvedValue({ enabled: true, ready: false, weather: 'clear', day: 123 })
    const w = render(); await flushPromises()
    expect(w.find('.ag-region-board').exists()).toBe(false)
    expect(w.text()).not.toContain('PROTOTYPE')
    expect(api.route).not.toHaveBeenCalled()
  })
  it.each(['prototype', 'bad terrain', 'bad resource'])('refuses %s rather than displaying invented facts', async defect => {
    const reply = fixture()
    if (defect === 'prototype') reply.atlas!.provenance = 'prototype'
    if (defect === 'bad terrain') reply.atlas!.terrain[0] = 'invented' as never
    if (defect === 'bad resource') reply.atlas!.deposits[1]!.at = [99, 99]
    api.atlas.mockResolvedValue(reply)
    const w = render(); await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    expect(w.find('.ag-region-board').exists()).toBe(false)
  })
  it('draws towns of every one of the twelve levels, and refuses a level beyond them', async () => {
    // ag-town-18: a heavy user's town stands at 大城市 and above (levels 4–11); one such town must not blank the map.
    const reply = fixture()
    reply.atlas!.towns[1]!.tier = 7
    reply.atlas!.towns[2]!.tier = 11
    api.atlas.mockResolvedValue(reply)
    const w = render(); await flushPromises()
    expect(w.find('.ag-region-board').exists()).toBe(true)
    expect(w.text()).toContain('Faraway')
    wrapper?.unmount()
    const beyond = fixture()
    beyond.atlas!.towns[1]!.tier = 12
    api.atlas.mockResolvedValue(beyond)
    const refused = render(); await flushPromises()
    expect(refused.find('.ag-region-board').exists()).toBe(false)
    expect(refused.find('[role="alert"]').exists()).toBe(true)
  })
  it('draws only disclosed resources and asks the server for the selected journey', async () => {
    const w = render(); await flushPromises()
    expect(api.atlas.mock.calls[0]![0]).toBe(false)
    expect(w.findAll('.ag-atlas-deposit')).toHaveLength(1)
    expect(w.findAll('.ag-atlas-area')).toHaveLength(1)
    expect(w.html()).not.toContain('quantity')
    await w.get('[data-testid="live-atlas-destination"]').setValue('near'); await flushPromises()
    expect(api.route).toHaveBeenCalledWith('near', expect.any(AbortSignal))
    expect(w.get('[data-testid="live-atlas-route"]').text()).toContain('Nearby')
    expect(w.get('.ag-live-route').attributes('points')).toBe('2.5,2.5 3.5,2.5')
  })
  it('admin reads the aggregate without requesting a personal origin', async () => {
    const reply = fixture(); reply.atlas!.towns.forEach(town => { town.mine = false }); api.atlas.mockResolvedValue(reply)
    const w = render(true); await flushPromises()
    expect(api.atlas.mock.calls[0]![0]).toBe(true)
    expect(w.find('.ag-map-key .ag-seal[data-mine]').exists()).toBe(false)
    await w.get('[data-testid="live-atlas-destination"]').setValue('near'); await flushPromises()
    expect(api.route).not.toHaveBeenCalled()
    expect(w.find('[data-testid="live-atlas-route"]').exists()).toBe(false)
  })
  it('aborts stale requests and rejects a route for another origin', async () => {
    let finish!: (route: AtlasRoute) => void
    api.route.mockImplementationOnce(() => new Promise<AtlasRoute>(resolve => { finish = resolve }))
    const w = render(); await flushPromises()
    await w.get('select').setValue('near'); await flushPromises()
    const signal = api.route.mock.calls[0]![1] as AbortSignal
    await w.get('select').setValue('far'); await flushPromises()
    expect(signal.aborted).toBe(true)
    finish(journey('near')); await flushPromises()
    expect(w.get('[data-testid="live-atlas-route"]').text()).toContain('Faraway')
    api.route.mockResolvedValue({ ...journey('near'), from: 'somebody-else' })
    await w.get('select').setValue('near'); await flushPromises()
    expect(w.find('[data-testid="live-atlas-route"]').exists()).toBe(false)
    expect(w.find('.ag-atlas-side [role="alert"]').exists()).toBe(true)
  })
  it('loads an island with no rivers and no roads (empty or null layers)', async () => {
    const reply = fixture()
    ;(reply.atlas as unknown as Record<string, unknown>).rivers = null
    ;(reply.atlas as unknown as Record<string, unknown>).roads = null
    api.atlas.mockResolvedValue(reply)
    const w = render(); await flushPromises()
    expect(w.find('.ag-region-board').exists()).toBe(true)
    // Only the test canvas's own paint warning, never the map refused.
    expect(w.findAll('[role="alert"]').map((a) => a.text())).not.toContain(zh.town.atlas.liveFailed)
    expect(w.findAll('.ag-live-river')).toHaveLength(0)
  })
  it('lists every way a shipment could take, the chosen one marked, by the network model', async () => {
    api.route.mockImplementation(async (id: string): Promise<AtlasRoute> => ({ ...journey(id), model: 'ag-network-1', mode: 'ship', vessel: 'sampan', amount: 10, freight: 9, load: 12, trips: 1,
      ways: [{ mode: 'ship', vessel: 'sampan', hours: 3.2, freight: 9, load: 12, trips: 1 }, { mode: 'cart', hours: 9.5, freight: 14, load: 20, trips: 1 }] }))
    const w = render(); await flushPromises()
    await w.get('[data-testid="live-atlas-destination"]').setValue('near'); await flushPromises()
    const ways = w.findAll('[data-testid="live-atlas-ways"] li')
    expect(ways).toHaveLength(2)
    expect(ways[0]!.text()).toContain('舢板')
    expect(ways[0]!.attributes('aria-current')).toBe('true')
    expect(ways[1]!.text()).toContain('陆运')
    expect(w.get('[data-testid="live-atlas-route"]').text()).not.toContain('无路可达')
  })
  it('moves a craft only in its own stretch: it waits at the start while the goods go to the quay', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-09T10:00:00Z'), toFake: ['Date'] })
    const reply = fixture()
    // Six hours in all: two by lorry to the quay, three at sea, one from the quay; an hour in, still on the lorry leg.
    reply.atlas!.journeys = [{ id: 'j1', mode: 'ship', out: true, departsAt: '2026-12-09T09:00:00Z', arrivesAt: '2026-12-09T15:00:00Z',
      cells: [[2, 2], [5, 2], [8, 2]], legs: [{ mode: 'cart', hours: 2, moves: false }, { mode: 'ship', hours: 3, moves: true }, { mode: 'cart', hours: 1, moves: false }] }]
    api.atlas.mockResolvedValue(reply)
    const w = render(); await flushPromises()
    const marker = w.get('[data-testid="live-atlas-craft"][data-journey="j1"]')
    expect([marker.attributes('cx'), marker.attributes('cy')]).toEqual(['2.5', '2.5'])
  })
  it('retains the last valid map on a refresh failure and aborts on unmount', async () => {
    const w = render(); await flushPromises()
    api.atlas.mockRejectedValue(new Error('network'))
    await w.get('.ag-live-actions button:last-child').trigger('click'); await flushPromises()
    expect(w.find('.ag-region-board').exists()).toBe(true)
    expect(w.find('[role="alert"]').exists()).toBe(true)
    const signal = api.atlas.mock.calls.at(-1)![1] as AbortSignal
    w.unmount(); wrapper = undefined
    expect(signal.aborted).toBe(true)
  })
  it('draws each town’s leaning and today’s events, and the pairs the campaign set against each other', async () => {
    const reply = fixture()
    reply.atlas!.towns[1] = { ...reply.atlas!.towns[1]!, leaning: { fervour: 75, alignment: 60 }, events: ['fighting', 'rally'] }
    reply.atlas!.towns[2] = { ...reply.atlas!.towns[2]!, leaning: { fervour: 70, alignment: -55 } }
    reply.atlas!.conflicts = [{ a: 'near', b: 'far', relation: { score: -72, level: 'strained' }, severed: true, hostile: true }]
    api.atlas.mockResolvedValue(reply)
    const w = render(); await flushPromises()
    expect(w.findAll('svg.ag-region-map circle.ag-map-leaning')).toHaveLength(2)
    expect(w.findAll('[data-testid="town-region-event"]').map((m) => m.attributes('data-kind'))).toEqual(['fighting'])
    expect(w.findAll('.ag-region-link[data-hostile]')).toHaveLength(1)
    wrapper?.unmount()
    const bad = fixture()
    bad.atlas!.towns[1] = { ...bad.atlas!.towns[1]!, events: ['invented'] }
    api.atlas.mockResolvedValue(bad)
    const refused = render(); await flushPromises()
    expect(refused.find('.ag-region-board').exists()).toBe(false)
  })
})
