import { catalogI18n } from '@/__tests__/catalogI18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import AvailableChannelsView from '../AvailableChannelsView.vue'

const mock = vi.hoisted(() => ({ auth: {} as any, live: {} as any }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mock.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: null }) }))
vi.mock('@/composables/useLivePricingCatalog', () => ({ useLivePricingCatalog: () => mock.live }))

beforeEach(() => {
  mock.auth = reactive({ isAdmin: false })
  mock.live = reactive({ loading: false, rates: { 8: 0 }, channelsError: false, channelsUpdatedAt: '2026-12-10', refresh: vi.fn(), channels: [{ name: 'Channel', description: '', platforms: [{ platform: 'openai', groups: [{ id: 8, name: 'Example group', platform: 'openai', subscription_type: 'standard', rate_multiplier: .5, peak_rate_enabled: false, is_exclusive: false }], supported_models: [{ name: 'gpt-example', platform: 'openai', pricing: null }] }] }] })
})
function render() {
  return mount(AvailableChannelsView, { global: { plugins: [catalogI18n()], stubs: { AppLayout: { template: '<main><slot /></main>' }, RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' }, ConfiguredChannels: true, SupportedModelChip: { props: ['model'], template: '<span>{{ model.name }}</span>' }, PricingCurrencyNote: true } } })
}
describe('Models & groups customer pricing surface', () => {
  it('leaves the title to the page header and shows a zero personal rate without health widgets', () => {
    const wrapper = render()
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.get('h2').text()).toBe('Channel')
    expect(wrapper.get('.models-groups-rate').text()).toContain('个人倍率0×')
    expect(wrapper.text()).toContain('gpt-example')
    expect(wrapper.findAll('a[href^="/monitor"]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('待观测')
    wrapper.unmount()
  })
  it('retains access to the group price detail instead of treating reference chips as final paid prices', () => {
    const wrapper = render()
    expect(wrapper.findAll('a[href="/model-plaza"]').length).toBeGreaterThan(0)
    expect(wrapper.text()).toContain('参考单价')
    expect(wrapper.text()).toContain('本人实付价格')
    wrapper.unmount()
  })
})
