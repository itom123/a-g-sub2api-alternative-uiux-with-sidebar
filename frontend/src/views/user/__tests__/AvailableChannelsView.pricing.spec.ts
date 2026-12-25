import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { catalogI18n } from '@/__tests__/catalogI18n'
import { currencyRate } from '@/utils/currency'
import AvailableChannelsView from '../AvailableChannelsView.vue'

const mock = vi.hoisted(() => ({ live: {} as any, monitor: vi.fn() }))
vi.mock('@/composables/useLivePricingCatalog', () => ({ useLivePricingCatalog: () => mock.live }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/api/channelMonitorV2', () => ({ getMatrix: mock.monitor, getDimensions: mock.monitor }))

const price = (input: number, output: number) => ({ billing_mode: 'token', input_price: input / 1e6, output_price: output / 1e6, cache_read_price: null, cache_write_price: null, intervals: [] })
const model = (name: string, platform: string, input: number, output: number, more = {}) => ({ name, platform, pricing: price(input, output), official_pricing: null, ...more })
const group = (id: number, name: string, rate: number, models: object[], more = {}) => ({ id, name, platform: 'openai', subscription_type: 'standard', description: '', rate_multiplier: rate, is_exclusive: false, models, ...more })
beforeEach(() => {
  mock.monitor.mockReset()
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '2026-12-10', updatedAt: '', nextRefreshAt: '' }
  mock.live = reactive({ loading: false, catalogError: false, refresh: vi.fn(), catalog: { description: '', groups: [
    group(8, 'Free', 0.5, [model('gpt-a', 'openai', 2, 10), model('__other__', 'openai', 1, 1)], { user_rate_multiplier: 0 }),
    group(9, '交响', 0.3, [model('gpt-a', 'openai', 2, 10), model('claude-x', 'openai', 2, 10, { served_model: 'gpt-a' })], { platform: 'composite', rpm_limit: 20 }),
  ] } })
})
function render(stubs: object = { ModelSheet: true }) {
  return mount(AvailableChannelsView, { global: { plugins: [catalogI18n()], stubs: { AppLayout: { template: '<main><slot /></main>' }, RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : `${to.path}?group=${to.query?.group}`"><slot /></a>' }, ...stubs } } })
}
describe('Models & groups customer pricing surface', () => {
  it('opens on the group that sends a name elsewhere, and wires the name to the model that answers and is billed', () => {
    const wrapper = render()
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toContain('交响')
    expect(wrapper.findAll('[data-side="in"] button').map(row => row.attributes('aria-label'))).toEqual(['gpt-a → gpt-a', 'claude-x → gpt-a'])
    expect(wrapper.findAll('[data-side="out"] li')).toHaveLength(1)
    expect(wrapper.get('[data-side="out"]').text()).toContain('¥21.00')
    expect(wrapper.text()).toContain('20')
    wrapper.unmount()
  })
  it('opens a model on the prices of the group the reader is looking at', async () => {
    const wrapper = render({ BaseDialog: { props: ['show', 'title'], template: '<section v-if="show" data-testid="sheet"><h2>{{ title }}</h2><slot /></section>' } })
    await wrapper.findAll('[data-side="in"] button')[0]!.trigger('click')
    const sheet = wrapper.get('[data-testid="sheet"]')
    // The free group is cheaper; the wire that was pressed belongs to the other one.
    expect(sheet.get('.ag-figures').text()).toContain('¥21.00')
    expect(sheet.get('.ins-offers [data-on]').text()).toContain('交响')
    wrapper.unmount()
  })
  it('keeps a personal rate of zero, and leaves out what has no name', async () => {
    const wrapper = render()
    const free = wrapper.findAll('[role="tab"]').find(tab => tab.text().includes('Free'))!
    expect(free.text()).toContain('0×')
    await free.trigger('click')
    expect(wrapper.findAll('[data-side="in"] button')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('__other__')
    wrapper.unmount()
  })
  it('leads to the prices of the same group, and asks for prices only', () => {
    const wrapper = render()
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toContain('/model-plaza?group=9')
    expect(wrapper.text()).not.toContain('待观测')
    expect(mock.monitor).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('says a failure with another try, and that no group is open to the reader', async () => {
    mock.live.catalog = null; mock.live.catalogError = true
    const failed = render()
    await failed.get('[role="alert"] button').trigger('click')
    expect(mock.live.refresh).toHaveBeenCalledWith(true)
    failed.unmount()
    mock.live.catalogError = false; mock.live.catalog = { description: '', groups: [] }
    const none = render()
    expect(none.get('.empty-state').text()).toContain('请联系管理员确认授权')
    none.unmount()
  })
})
