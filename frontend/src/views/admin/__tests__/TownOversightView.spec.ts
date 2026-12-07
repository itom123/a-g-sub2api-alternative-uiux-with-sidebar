import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import thriving from '@/components/town/__tests__/fixtures/town-thriving.json'

const api = vi.hoisted(() => ({ getAdminTowns: vi.fn(), getAdminTown: vi.fn(), getAdminTownSave: vi.fn() }))
vi.mock('@/api/town', () => api)
import TownOversightView from '../TownOversightView.vue'

const entries = [1, 2].map(userId => ({ userId, email: `customer-${userId}@example.test`, name: `Town ${userId}`, points: userId * 260, condition: 'thriving', ready: true, summary: { homes: 40 } }))
const render = () => mount(TownOversightView, { global: {
  plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })],
  stubs: { AppLayout: { template: '<main><slot /></main>' }, TownViewer: { props: ['save'], template: '<div data-testid="world">{{ save }}</div>' } },
} })
beforeEach(() => {
  vi.resetAllMocks()
  api.getAdminTowns.mockResolvedValue({ enabled: true, items: entries, total: 51, pageSize: 50, page: 1 })
  api.getAdminTown.mockResolvedValue(thriving)
  api.getAdminTownSave.mockResolvedValue('{"world":1}')
})
describe('administrator Town oversight', () => {
  it('pages and searches on the server, and inspects a selected customer using read-only APIs', async () => {
    const wrapper = render(); await flushPromises()
    expect(api.getAdminTowns).toHaveBeenLastCalledWith(1, '', expect.any(AbortSignal))
    await wrapper.get('.town-oversight-pager button:last-child').trigger('click'); await flushPromises()
    expect(api.getAdminTowns).toHaveBeenLastCalledWith(2, '', expect.any(AbortSignal))
    await wrapper.get('input').setValue('  customer  ')
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(api.getAdminTowns).toHaveBeenLastCalledWith(1, 'customer', expect.any(AbortSignal))
    await wrapper.get('.town-oversight-rows button').trigger('click'); await flushPromises()
    expect(api.getAdminTown).toHaveBeenCalledWith(1, expect.any(AbortSignal))
    expect(api.getAdminTownSave).toHaveBeenCalledWith(1, expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="world"]').text()).toBe('{"world":1}')
    expect(wrapper.findAll('input')).toHaveLength(1)
    wrapper.unmount()
  })
  it('does not display a late save for the previously selected customer', async () => {
    let finishFirst!: (save: string) => void
    api.getAdminTownSave.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve })).mockResolvedValueOnce('{"world":2}')
    const wrapper = render(); await flushPromises()
    await wrapper.findAll('.town-oversight-rows button')[0].trigger('click'); await flushPromises()
    const oldSignal = api.getAdminTown.mock.calls[0][1] as AbortSignal
    await wrapper.findAll('.town-oversight-rows button')[1].trigger('click'); await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    finishFirst('{"world":1}'); await flushPromises()
    expect(wrapper.get('[data-testid="world"]').text()).toBe('{"world":2}')
    wrapper.unmount()
    expect((api.getAdminTown.mock.calls[1][1] as AbortSignal).aborted).toBe(true)
  })
  it('reports an unavailable overview and never requests a save before founding', async () => {
    api.getAdminTowns.mockRejectedValueOnce(new Error('offline'))
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[role="alert"]').exists()).toBe(true)
    await wrapper.get('header button').trigger('click'); await flushPromises()
    api.getAdminTown.mockResolvedValueOnce({ ...thriving, ready: false })
    await wrapper.get('.town-oversight-rows button').trigger('click'); await flushPromises()
    expect(api.getAdminTownSave).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="world"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
