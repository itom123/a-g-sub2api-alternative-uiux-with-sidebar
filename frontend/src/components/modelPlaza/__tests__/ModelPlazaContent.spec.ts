import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'

const mock = vi.hoisted(() => ({ admin: false, refresh: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, get isAdmin() { return mock.admin } }) }))
vi.mock('@/stores/pricingCatalog', () => ({ usePricingCatalogStore: () => ({ loading: false, refresh: mock.refresh }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))

function group(): ModelPlazaGroup {
  return { id: 1, name: '组合分组', platform: 'multi', subscription_type: 'standard', description: '', rate_multiplier: .2, user_rate_multiplier: 0,
    peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false,
    image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
    models: [ { name: 'deepseek-flash', platform: 'deepseek', pricing: null, official_pricing: null }, { name: 'gpt-model', platform: 'openai', pricing: null, official_pricing: null } ] as PlazaModel[] }
}
function render() {
  return mount(ModelPlazaContent, { props: { response: { groups: [group()], description: '' }, loading: false }, global: { stubs: {
    RouterLink: { template: '<a><slot /></a>' }, PricingCurrencyNote: true,
    PriceComparisonExplorer: { props: ['groups'], template: '<div data-testid="comparison-stub">{{ groups.flatMap(g => g.models.map(m => m.name)).join(" ") }}</div>' },
    PlazaGroupSection: { props: ['group'], template: '<section data-testid="table-stub">{{ group.models.map(m => m.name).join(" ") }}</section>' },
    PricingVisibilityPanel: { emits: ['changed'], template: '<button data-testid="visibility-stub" @click="$emit(\'changed\')">设置</button>' }
  } } })
}
beforeEach(() => { mock.admin = false; mock.refresh.mockReset() })
describe('model plaza comparison workspace', () => {
  it('switches between comparison and complete details without refreshing or saving', async () => {
    const wrapper = render()
    expect(wrapper.get('[data-testid="comparison-stub"]').text()).toContain('deepseek-flash')
    expect(wrapper.find('[data-testid="table-stub"]').exists()).toBe(false)
    await wrapper.get('[data-testid="pricing-view-table"]').trigger('click')
    expect(wrapper.get('[data-testid="table-stub"]').text()).toContain('deepseek-flash')
    expect(wrapper.get('[data-testid="comparison-stub"]').isVisible()).toBe(false)
    await wrapper.get('[data-testid="pricing-view-compare"]').trigger('click')
    expect(wrapper.find('[data-testid="comparison-stub"]').exists()).toBe(true)
    expect(mock.refresh).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('uses concrete model providers in composite group filtering for both views', async () => {
    const wrapper = render()
    await wrapper.get('select[aria-label="供应商筛选"]').setValue('deepseek')
    expect(wrapper.get('[data-testid="comparison-stub"]').text()).toBe('deepseek-flash')
    await wrapper.get('[data-testid="pricing-view-table"]').trigger('click')
    expect(wrapper.get('[data-testid="table-stub"]').text()).toBe('deepseek-flash')
    expect(wrapper.get('select[aria-label="倍率筛选"] option[value="0"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('retains admin-only server-confirmed disclosure controls', async () => {
    const customer = render()
    expect(customer.find('[data-testid="visibility-stub"]').exists()).toBe(false)
    customer.unmount()
    mock.admin = true
    const admin = render()
    await admin.get('[data-testid="visibility-stub"]').trigger('click')
    expect(mock.refresh).toHaveBeenCalledWith(true)
    admin.unmount()
  })
})
