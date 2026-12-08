import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import en from '@/i18n/locales/en'
import thriving from '@/components/town/__tests__/fixtures/town-thriving.json'

const api = vi.hoisted(() => ({ getAdminTowns: vi.fn(), getAdminTown: vi.fn(), getAdminTownSave: vi.fn() }))
const overviewApi = vi.hoisted(() => ({ getAdminTownOverview: vi.fn() }))
// The page measures itself to choose beside-the-ledger or a phone's whole-page reader.
const pageWidth = vi.hoisted(() => ({ value: 1200 }))
vi.mock('@/api/town', () => api)
vi.mock('@/api/townOversight', () => overviewApi)
vi.mock('@vueuse/core', async (original) => ({ ...(await original<typeof import('@vueuse/core')>()), useElementSize: () => ({ width: ref(pageWidth.value), height: ref(800) }) }))
import TownOversightView from '../TownOversightView.vue'

const entry = (userId: number, extra: Record<string, unknown> = {}) => ({ userId, email: `customer-${userId}@example.test`, name: `Town ${userId}`, tier: 1, points: 1000 - userId, condition: 'thriving', ready: true, catchingUp: false, summary: { homes: 40 }, ...extra })
const aggregate = (customers: number) => ({ customers, founded: customers - 1, unfounded: 1, catchingUp: 0, conditions: { thriving: customers - 1 }, tiers: [0, customers - 1, 0, 0], stages: { growing: customers - 1 }, stagesCounted: customers - 1, points: { total: 5000, median: 900, p90: 990, max: 999, bins: [{ from: 0, to: 15, towns: 0 }, { from: 500, to: 1500, towns: customers - 1 }] }, homes: 400, residents: 1600, buildings: 30, problems: 2, complete: true })
const page = (items: unknown[], total = items.length, pageNo = 1) => ({ enabled: true, items, total, page: pageNo, pageSize: 50 })
const detail = (userId: number, extra: Record<string, unknown> = {}) => ({ ...thriving, name: `Town ${userId}`, customer: { userId, email: `customer-${userId}@example.test` }, ...extra })

async function render(path = '/admin/town') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/town', component: { template: '<div />' } }] })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(TownOversightView, {
    attachTo: document.body,
    global: {
      plugins: [router, createI18n({ legacy: false, locale: 'en', messages: { en } })],
      stubs: { AppLayout: { template: '<main><slot /></main>' }, TownViewer: { props: ['save'], template: '<div data-testid="world">{{ save }}</div>' }, WorldAtlasLive: { props: { admin: Boolean }, template: '<div data-testid="atlas-stub" :data-admin="admin" />' } },
    },
  })
  await flushPromises()
  return { wrapper, router }
}
const rows = (wrapper: Awaited<ReturnType<typeof render>>['wrapper']) => wrapper.findAll('[data-testid="town-ledger-row"]')

beforeEach(() => {
  vi.resetAllMocks()
  pageWidth.value = 1200
  api.getAdminTowns.mockResolvedValue(page([entry(1), entry(2)], 51))
  api.getAdminTown.mockImplementation(async (id: number) => detail(id))
  api.getAdminTownSave.mockImplementation(async (id: number) => `{"world":${id}}`)
  overviewApi.getAdminTownOverview.mockImplementation(async (search: string) => ({ enabled: true, generatedAt: '2026-12-07T20:00:00Z', search, tierFrom: [0, 150, 1500, 15000], county: aggregate(64), matched: search ? aggregate(3) : null }))
})

describe('administrator Town oversight', () => {
  it('says which customers each figure covers: the county, a search, and the page on screen', async () => {
    const { wrapper } = await render()
    expect(overviewApi.getAdminTownOverview).toHaveBeenLastCalledWith('', expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="county-population"]').text()).toContain('64 customers')
    expect(wrapper.get('[data-testid="ledger-span"]').text()).toBe('1–2 of 51')
    expect(wrapper.find('[data-testid="county-scope-matched"]').exists()).toBe(false)
    await wrapper.get('#town-search').setValue('  needle  ')
    await wrapper.get('form[role="search"]').trigger('submit')
    await flushPromises()
    expect(api.getAdminTowns).toHaveBeenLastCalledWith(1, 'needle', expect.any(AbortSignal))
    expect(overviewApi.getAdminTownOverview).toHaveBeenLastCalledWith('needle', expect.any(AbortSignal))
    // A search reads its own customers first, and the county stays one press away.
    expect(wrapper.get('[data-testid="county-scope-matched"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="county-population"]').text()).toContain('3 customers')
    await wrapper.get('[data-testid="county-scope-county"]').trigger('click')
    expect(wrapper.get('[data-testid="county-population"]').text()).toContain('64 customers')
    wrapper.unmount()
  })

  it('opens the first town beside the ledger once, and keeps the selection as one id in the address', async () => {
    const { wrapper, router } = await render()
    expect(router.currentRoute.value.query.town).toBe('1')
    expect(api.getAdminTown).toHaveBeenCalledWith(1, expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="world"]').text()).toBe('{"world":1}')
    await rows(wrapper)[1]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBe('2')
    expect(rows(wrapper)[1]!.attributes('aria-current')).toBe('true')
    // Closed by the administrator: a refresh never reopens a town for them.
    await wrapper.get('[data-testid="reader-close"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBeUndefined()
    await wrapper.get('[data-testid="oversight-refresh"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBeUndefined()
    expect(wrapper.find('[data-testid="town-reader-idle"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('refreshes the selected customer by id (never a stale row) and keeps the town in view while it reloads', async () => {
    const { wrapper } = await render('/admin/town?town=2')
    expect(wrapper.get('#ag-reader-title').text()).toBe('Town 2')
    let finish!: () => void
    api.getAdminTowns.mockResolvedValue(page([entry(1), entry(2, { name: 'Renamed 2', email: 'new-2@example.test' })], 51))
    api.getAdminTown.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(detail(2, { name: 'Renamed 2', customer: { userId: 2, email: 'new-2@example.test' } })) }))
    await wrapper.get('[data-testid="oversight-refresh"]').trigger('click')
    await flushPromises()
    // Still reading the old figures while the new ones come in, not a blank panel.
    expect(wrapper.get('[data-testid="world"]').text()).toBe('{"world":2}')
    finish()
    await flushPromises()
    expect(api.getAdminTown).toHaveBeenLastCalledWith(2, expect.any(AbortSignal))
    expect(wrapper.get('#ag-reader-title').text()).toBe('Renamed 2')
    expect(wrapper.get('[data-testid="reader-email"]').text()).toBe('new-2@example.test')
    wrapper.unmount()
  })

  it('says when a search or another page no longer lists the open town, and when the customer is gone', async () => {
    const { wrapper } = await render('/admin/town?town=2')
    api.getAdminTowns.mockResolvedValue(page([entry(7)], 1))
    await wrapper.get('#town-search').setValue('seven')
    await wrapper.get('form[role="search"]').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="reader-outside"]').exists()).toBe(true)
    expect(wrapper.get('#ag-reader-title').text()).toBe('Town 2')
    // Deleted (or made an administrator) since: the server answers 404, and no save is asked for.
    api.getAdminTown.mockRejectedValueOnce({ status: 404, message: 'Customer not found' })
    api.getAdminTownSave.mockClear()
    await wrapper.get('[data-testid="oversight-refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="reader-missing"]').text()).toContain('ID 2')
    expect(api.getAdminTownSave).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="world"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('aborts and ignores a late reading for a town no longer chosen', async () => {
    let finishFirst!: (save: string) => void
    api.getAdminTownSave.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
    const { wrapper } = await render()
    const oldSignal = api.getAdminTown.mock.calls[0]![1] as AbortSignal
    await rows(wrapper)[1]!.trigger('click')
    await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    finishFirst('{"world":"late"}')
    await flushPromises()
    expect(wrapper.get('[data-testid="world"]').text()).toBe('{"world":2}')
    wrapper.unmount()
    expect((api.getAdminTown.mock.calls.at(-1)![1] as AbortSignal).aborted).toBe(true)
  })

  it('never asks for a save before a town is founded', async () => {
    api.getAdminTown.mockResolvedValueOnce(detail(1, { ready: false }))
    const { wrapper } = await render()
    expect(api.getAdminTownSave).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="world"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves to the last page that still has rows when the scope shrank', async () => {
    const { wrapper } = await render()
    api.getAdminTowns.mockReset()
    api.getAdminTowns.mockResolvedValueOnce(page([], 30, 2)).mockResolvedValueOnce(page([entry(1)], 30, 1))
    await wrapper.get('[data-testid="ledger-next"]').trigger('click')
    await flushPromises()
    expect(api.getAdminTowns.mock.calls.map((call) => call[0])).toEqual([2, 1])
    expect(rows(wrapper)).toHaveLength(1)
    wrapper.unmount()
  })

  it('beside the reader, Up and Down move the selection through the rows', async () => {
    const { wrapper, router } = await render()
    await rows(wrapper)[0]!.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBe('2')
    await rows(wrapper)[1]!.trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBe('1')
    wrapper.unmount()
  })

  it('on a phone, a chosen town takes the page, with Back to the list and steps to the next town', async () => {
    pageWidth.value = 390
    const { wrapper, router } = await render()
    expect(router.currentRoute.value.query.town).toBeUndefined()
    expect(wrapper.find('[data-testid="town-reader"]').exists()).toBe(false)
    await rows(wrapper)[0]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBe('1')
    const reader = wrapper.get('[data-testid="town-reader"]')
    expect(reader.attributes('data-mode')).toBe('page')
    expect(wrapper.get('[data-testid="town-ledger"]').isVisible()).toBe(false)
    // Arrows on the list only move focus on a phone; the reader steps through towns instead.
    await wrapper.get('[data-testid="reader-next"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBe('2')
    await wrapper.get('[data-testid="reader-back"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.town).toBeUndefined()
    wrapper.unmount()
  })

  it('shows the ledger even when county figures fail, and opens the live admin atlas only on request', async () => {
    overviewApi.getAdminTownOverview.mockRejectedValueOnce(new Error('offline'))
    const { wrapper, router } = await render()
    expect(wrapper.get('[data-testid="county-band"]').text()).toContain('could not be loaded')
    expect(rows(wrapper)).toHaveLength(2)
    expect(wrapper.find('[data-testid="atlas-stub"]').exists()).toBe(false)
    await wrapper.get('[data-testid="oversight-tab-atlas"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.view).toBe('atlas')
    expect(wrapper.get('[data-testid="atlas-stub"]').attributes('data-admin')).toBe('true')
    wrapper.unmount()
  })
})
