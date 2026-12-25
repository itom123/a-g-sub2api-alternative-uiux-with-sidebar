import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { catalogI18n } from '@/__tests__/catalogI18n'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import Select from '@/components/common/Select.vue'
import { currencyRate } from '@/utils/currency'
import ModelPlazaContent from '../ModelPlazaContent.vue'

const mock = vi.hoisted(() => ({ admin: false, query: {} as Record<string, string>, refresh: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, get isAdmin() { return mock.admin } }) }))
vi.mock('@/stores/pricingCatalog', () => ({ usePricingCatalogStore: () => ({ loading: false, refresh: mock.refresh }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn().mockResolvedValue(true) }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: mock.query }) }))

const price = (input: number, output: number) => ({ billing_mode: 'token', input_price: input / 1e6, output_price: output / 1e6, cache_read_price: input / 1e7, cache_write_price: null, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] })
const model = (name: string, platform: string, input: number, output: number, more: object = {}) => ({ name, platform, pricing: price(input, output), official_pricing: price(input, output), ...more }) as unknown as PlazaModel
const group = (id: number, name: string, rate: number, models: PlazaModel[], more: Partial<ModelPlazaGroup> = {}) => ({ id, name, platform: 'openai', subscription_type: 'standard', description: '', rate_multiplier: rate, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false, models, ...more }) as ModelPlazaGroup
const groups = [
  group(1, 'GPT', 0.2, [model('gpt-a', 'openai', 2, 10), model('gpt-b', 'openai', 10, 50)]),
  group(2, '交响', 0.3, [model('gpt-a', 'openai', 2, 10), model('deepseek-flash', 'deepseek', 0.1, 0.6), model('claude-x', 'openai', 2, 10, { served_model: 'gpt-a' })], { platform: 'composite', description: '多模型线路。以下调用名会转到对应模型：\nclaude-x → gpt-a' }),
]
function render(props: object = {}) {
  return mount(ModelPlazaContent, { attachTo: document.body, props: { response: { groups, description: '' }, loading: false, ...props }, global: { plugins: [catalogI18n()], stubs: {
    RouterLink: { template: '<a><slot /></a>' }, PricingVisibilityPanel: { emits: ['changed'], template: '<button data-testid="visibility-stub" @click="$emit(\'changed\')" />' },
  } } })
}
const names = (wrapper: ReturnType<typeof render>) => wrapper.findAll('[role="option"]').map(option => option.attributes('data-ins'))
const corner = (wrapper: ReturnType<typeof render>, place: string) => wrapper.get(`[data-place="${place}"]`).text()

beforeEach(() => {
  mock.admin = false; mock.query = {}; mock.refresh.mockReset(); document.body.innerHTML = ''
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '2026-12-10', updatedAt: '', nextRefreshAt: '' }
})
describe('the price dial', () => {
  it('is the page: no second view, every model of every provider once, the cheapest price drawn', () => {
    const wrapper = render()
    expect(wrapper.find('[role="tab"]').exists()).toBe(false)
    // The name the group sends elsewhere stands with the provider that answers it.
    expect(names(wrapper)).toEqual(['openai:gpt-a', 'openai:claude-x', 'openai:gpt-b', 'deepseek:deepseek-flash'])
    expect(wrapper.get('[data-ins="openai:gpt-a"]').attributes('aria-label')).toContain('¥14.00')
    wrapper.unmount()
  })
  it('writes the whole price list of the model that is pointed at, by key as by pointer', async () => {
    const wrapper = render()
    const first = wrapper.get('[role="option"][tabindex="0"]')
    expect(corner(wrapper, 'who')).toContain('gpt-a')
    await first.trigger('keydown', { key: 'ArrowRight' })
    expect(corner(wrapper, 'who')).toContain('claude-x')
    expect(corner(wrapper, 'who')).toContain('由 gpt-a 应答并计费')
    await wrapper.get('[role="option"][tabindex="0"]').trigger('keydown', { key: 'ArrowRight' })
    expect(corner(wrapper, 'who')).toContain('gpt-b')
    expect(corner(wrapper, 'pay')).toContain('¥70.00')
    expect(corner(wrapper, 'pay')).toContain('¥350.00')
    expect(corner(wrapper, 'sheet')).toContain('¥1.40')
    wrapper.unmount()
  })
  it('turns to the prices of a group from the list or from the choice above, and says what the group is without its old list of routes', async () => {
    const wrapper = render()
    await wrapper.findAll('[data-place="groups"] button')[1]!.trigger('click')
    expect(wrapper.findComponent(Select).props('modelValue')).toBe(2)
    expect(names(wrapper)).toHaveLength(3)
    expect(corner(wrapper, 'pay')).toContain('¥21.00')
    expect(wrapper.text()).toContain('多模型线路。')
    expect(wrapper.text()).not.toContain('以下调用名')
    // The other group is still told, so the way back is in the same place.
    expect(wrapper.findAll('[data-place="groups"] button')).toHaveLength(2)
    wrapper.unmount()
  })
  it('spreads one provider over the dial and comes back', async () => {
    const wrapper = render()
    const bow = () => wrapper.findAll('.ins-dial-bow')
    await bow().find(element => element.attributes('aria-label')!.includes('DeepSeek'))!.trigger('click')
    expect(names(wrapper)).toEqual(['deepseek:deepseek-flash'])
    await bow()[0]!.trigger('click')
    expect(names(wrapper)).toHaveLength(4)
    wrapper.unmount()
  })
  it('opens on the group and the model of a link', () => {
    mock.query = { group: '2', model: 'flash' }
    const wrapper = render()
    expect(names(wrapper)).toEqual(['deepseek:deepseek-flash'])
    wrapper.unmount()
  })
  it('names a price that is not published instead of drawing or guessing it', () => {
    const wrapper = render({ response: { description: '', groups: [groups[0]!, group(3, 'H', 1, [{ name: 'secret', platform: 'kimi', pricing_hidden: true, pricing: null, official_pricing: null } as unknown as PlazaModel])] } })
    expect(names(wrapper)).toHaveLength(2)
    expect(wrapper.get('.ins-undrawn').text()).toContain('secret')
    wrapper.unmount()
  })
  it('shows dollars while there is no exchange rate, never a wrong yuan', () => {
    currencyRate.value = null
    const wrapper = render()
    expect(corner(wrapper, 'pay')).toContain('$2.00')
    expect(wrapper.text()).not.toContain('¥')
    wrapper.unmount()
  })
  it('keeps the place of the dial while loading, says a failure, and offers a way out of an empty search', async () => {
    const wrapper = render({ response: null, loading: true })
    expect(wrapper.get('[role="status"]').text()).not.toBe('')
    expect(wrapper.find('.ins-dial').exists()).toBe(true)
    await wrapper.setProps({ loading: false, error: true })
    expect(wrapper.get('[role="alert"]').text()).toContain('modelPlaza.loadFailed')
    await wrapper.setProps({ response: { groups, description: '' }, error: false })
    await wrapper.get('input').setValue('nothing-like-it')
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 350))
    expect(names(wrapper)).toHaveLength(0)
    wrapper.unmount()
  })
  it('opens one of its two explanations at a time, and keeps the title of the page the only one', async () => {
    mock.admin = true
    const wrapper = render({ response: { groups, description: '# 计费\n\n按百万 Token 计费。' } })
    const [visibility, billing] = wrapper.findAll('.pricing-foot .ag-floor button')
    expect(wrapper.find('.plaza-description h1').exists()).toBe(false)
    expect(wrapper.get('.plaza-description h2').text()).toBe('计费')
    await billing!.trigger('click')
    expect(billing!.attributes('aria-expanded')).toBe('true')
    await visibility!.trigger('click')
    expect([visibility!, billing!].map(button => button.attributes('aria-expanded'))).toEqual(['true', 'false'])
    wrapper.unmount()
  })
  it('retains admin-only server-confirmed disclosure controls', async () => {
    const customer = render()
    expect(customer.find('[data-testid="show-visibility"]').exists()).toBe(false)
    customer.unmount()
    mock.admin = true
    const admin = render()
    await admin.get('[data-testid="show-visibility"]').trigger('click')
    await admin.get('[data-testid="visibility-stub"]').trigger('click')
    expect(mock.refresh).toHaveBeenCalledWith(true)
    admin.unmount()
  })
})
