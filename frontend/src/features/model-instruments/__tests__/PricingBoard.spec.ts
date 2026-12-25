import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { catalogI18n } from '@/__tests__/catalogI18n'
import { currencyRate } from '@/utils/currency'
import PricingBoard from '../PricingBoard.vue'

const api = vi.hoisted(() => ({ getPricingBoard: vi.fn(), list: vi.fn(), listStandardPricing: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { channels: api } }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn().mockResolvedValue(true) }) }))
vi.mock('@/utils/currency', async () => ({ ...await vi.importActual<typeof import('@/utils/currency')>('@/utils/currency'), loadCurrencyRate: vi.fn() }))

const price = (input: number, output: number) => ({ billing_mode: 'token', input_price: input / 1e6, output_price: output / 1e6, cache_read_price: input / 1e7, cache_write_price: null, intervals: [] })
const model = (name: string, source: string, input: number, output: number, factor = 1) => ({ name, platform: 'openai', price_source: source, pricing: price(input * factor, output * factor), official_pricing: price(input, output) })
const group = (id: number, name: string, rate: number, models: object[]) => ({ id, name, platform: 'openai', subscription_type: 'standard', description: '', rate_multiplier: rate, is_exclusive: false, models })
const board = [
  group(6, 'GPT 管理', 0.2, [model('gpt-a', 'litellm', 1, 5), model('gpt-astra', 'group', 10, 50, 2)]),
  group(10, 'GPT 高档', 0.225, [model('gpt-a', 'litellm', 1, 5), model('gpt-astra', 'litellm', 10, 50), model('gpt-hand', 'channel', 4, 20)]),
]
const channel = { id: 1, name: 'openai', status: 'active', group_ids: [6, 10], model_pricing: [{ platform: 'openai', models: ['gpt-hand'] }] }
const standard = { items: [{ model: 'gpt-old', platform: 'openai', pricing: { found: true, ...price(3, 15), fast_multiplier: 2, long_context_input_threshold: 272000, long_context_input_multiplier: 2, long_context_output_multiplier: 1.5 } }], total: 1, page: 1, page_size: 50, source_updated_at: '2026-12-25T00:00:00Z' }

let wrapper: ReturnType<typeof render>
function render() {
  return mount(PricingBoard, { attachTo: document.body, global: { plugins: [catalogI18n()], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' }, Select: true, BaseDialog: true } } })
}
const socket = (name: string) => wrapper.get(`[data-socket="${name}"]`)
const press = (kind: string) => wrapper.get(`[data-testid="desk-${kind}"]`).trigger('click')
beforeEach(() => {
  vi.clearAllMocks(); document.body.innerHTML = ''
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '2026-12-10', updatedAt: '', nextRefreshAt: '' }
  api.getPricingBoard.mockResolvedValue(board); api.list.mockResolvedValue({ items: [channel], total: 1 }); api.listStandardPricing.mockResolvedValue(standard)
})
afterEach(() => wrapper.unmount())

describe('the price desk', () => {
  it('opens on the price that is not the official one, and shows which rule sets it and for whom', async () => {
    wrapper = render(); await flushPromises()
    expect(wrapper.get('.ins-desk-models [data-on]').attributes('data-ins')).toBe('openai:gpt-astra')
    expect(socket('group').text()).toContain('GPT 管理')
    expect(socket('group').text()).toContain('+100%')
    // Every figure has its name: yuan first, the dollars of the list under it.
    expect(socket('group').text()).toMatch(/输入\s*¥140\.00\s*\$20\s*输出\s*¥700\.00\s*\$100/)
    expect(socket('group').get('.ins-socket-facts').text()).toMatch(/缓存读取\s*¥14\.00/)
    expect(socket('catalog').text()).toMatch(/输入\s*¥70\.00\s*\$10\s*输出\s*¥350\.00\s*\$50/)
    expect(socket('channel').attributes('data-live')).toBeUndefined()
    expect(wrapper.get('[data-group="6"]').text()).toContain('+100%')
    expect(wrapper.get('[data-group="10"]').text()).not.toContain('%')
  })
  it('says what each group charges in the end, and which groups do not sell a model', async () => {
    wrapper = render(); await flushPromises()
    await wrapper.get('[data-ins="openai:gpt-hand"]').trigger('pointerenter')
    expect(wrapper.get('[data-group="10"]').text()).toContain('¥6.30 / ¥31.50')
    expect(wrapper.get('[data-group="6"]').attributes('data-none')).toBeDefined()
    expect(socket('channel').text()).toContain('openai')
    await socket('channel').get('button').trigger('click')
    expect(wrapper.emitted('maintain')?.[0]).toEqual([channel])
  })
  it('narrows to what is off, with its count, and has no filter for prices set by hand', async () => {
    wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="desk-off"]').text()).toMatch(/1$/)
    expect(wrapper.find('[data-testid="desk-hand"]').exists()).toBe(false)
    await press('off')
    expect(wrapper.findAll('.ins-desk-models [data-ins]').map(row => row.attributes('data-ins'))).toEqual(['openai:gpt-astra'])
  })
  it('leads from the catalogue price to the whole entry of that model', async () => {
    wrapper = render(); await flushPromises(); api.listStandardPricing.mockClear()
    await socket('catalog').get('button').trigger('click'); await new Promise(resolve => setTimeout(resolve, 300)); await flushPromises()
    expect(api.listStandardPricing.mock.calls.at(-1)?.[0]).toMatchObject({ search: 'gpt-astra', platform: 'all' })
    expect(wrapper.find('[data-testid="standard-card"]').exists()).toBe(true)
  })
  it('keeps the standard catalogue with every factor, in both currencies, without writing anything', async () => {
    wrapper = render(); await flushPromises()
    await press('standard'); await new Promise(resolve => setTimeout(resolve, 20)); await flushPromises()
    const card = wrapper.get('[data-testid="standard-card"]').text()
    for (const text of ['gpt-old', '¥21.00', '$3', '¥105.00', '$15', '×2', '272K', '×1.5']) expect(card).toContain(text)
    expect(wrapper.find('[data-testid="standard-card"] footer button').exists()).toBe(false)
  })
  it('asks the server for the last thing typed only', async () => {
    wrapper = render(); await flushPromises()
    await press('standard'); await new Promise(resolve => setTimeout(resolve, 20)); api.listStandardPricing.mockClear()
    const field = wrapper.get('input')
    await field.setValue('gp'); await field.setValue('gpt-o')
    await new Promise(resolve => setTimeout(resolve, 700)); await flushPromises()
    expect(api.listStandardPricing.mock.calls.map(([params]) => params.search)).toEqual(['gpt-o'])
  })
  it('says that nothing is on sale without blaming a filter, and offers the way back where there is one', async () => {
    api.getPricingBoard.mockResolvedValue([])
    wrapper = render(); await flushPromises()
    expect(wrapper.get('.empty-state').text()).toBe('还没有在售的模型')
    await press('off')
    expect(wrapper.get('.empty-state').find('button').exists()).toBe(true)
  })
  it('offers another try after a failure, and keeps the last prices when a refresh fails', async () => {
    api.getPricingBoard.mockRejectedValueOnce(new Error('down'))
    wrapper = render(); await flushPromises()
    expect(wrapper.get('[role="alert"]').find('button').exists()).toBe(true)
    ;(wrapper.vm as unknown as { refresh: () => void }).refresh(); await flushPromises()
    expect(wrapper.find('[data-testid="pricing-desk"]').exists()).toBe(true)
    api.getPricingBoard.mockRejectedValueOnce(new Error('down'))
    ;(wrapper.vm as unknown as { refresh: () => void }).refresh(); await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="pricing-desk"]').exists()).toBe(true)
  })
})
