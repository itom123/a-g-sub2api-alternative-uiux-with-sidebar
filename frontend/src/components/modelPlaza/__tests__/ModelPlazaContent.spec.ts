import { catalogI18n } from '@/__tests__/catalogI18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import Select from '@/components/common/Select.vue'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import { currencyRate } from '@/utils/currency'

const mock = vi.hoisted(() => ({ admin: false, refresh: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, get isAdmin() { return mock.admin } }) }))
vi.mock('@/stores/pricingCatalog', () => ({ usePricingCatalogStore: () => ({ loading: false, refresh: mock.refresh }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

function group(): ModelPlazaGroup {
  return { id: 1, name: '组合分组', platform: 'multi', subscription_type: 'standard', description: '', rate_multiplier: .2, user_rate_multiplier: 0,
    peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false,
    image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
    models: [ { name: 'deepseek-flash', platform: 'deepseek', pricing: null, official_pricing: null }, { name: 'gpt-model', platform: 'openai', pricing: null, official_pricing: null } ] as PlazaModel[] }
}
function render() {
  return mount(ModelPlazaContent, { props: { response: { groups: [group()], description: '' }, loading: false }, global: { plugins: [catalogI18n()], stubs: {
    RouterLink: { template: '<a><slot /></a>' }, PricingCurrencyNote: { template: '<p data-testid="note"><slot /></p>' },
    PriceComparisonExplorer: { props: ['groups'], template: '<div data-testid="comparison-stub">{{ groups.flatMap(g => g.models.map(m => m.name)).join(" ") }}</div>' },
    PlazaGroupSection: { props: ['group'], template: '<section data-testid="table-stub">{{ group.models.map(m => m.name).join(" ") }}</section>' },
    PricingVisibilityPanel: { emits: ['changed'], template: '<button data-testid="visibility-stub" @click="$emit(\'changed\')">设置</button>' }
  } } })
}
beforeEach(() => { mock.admin = false; mock.refresh.mockReset() })
describe('model plaza comparison workspace', () => {
  it('says which price each view shows, over its figures', async () => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '2026-12-10', updatedAt: '', nextRefreshAt: '' }
    const wrapper = render()
    expect(wrapper.get('[data-testid="note"] [data-testid="comparison-basis"]').text()).toBe('priceCompare.basis')
    await wrapper.get('[data-testid="pricing-view-table"]').trigger('click')
    expect(wrapper.get('[data-testid="note"]').text()).toBe('人民币 / 百万 Token已计入适用倍率')
    wrapper.unmount()
  })
  it('keeps the two views in place while the prices are on their way', async () => {
    const wrapper = render()
    await wrapper.setProps({ response: null, loading: true })
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(2)
    const panel = wrapper.get('[role="tabpanel"]')
    expect(panel.attributes('id')).toBe(wrapper.get('[role="tab"][aria-selected="true"]').attributes('aria-controls'))
    expect(panel.get('[role="status"]').text()).not.toBe('')
    expect(wrapper.find('[data-testid="comparison-stub"]').exists()).toBe(false)
    wrapper.unmount()
  })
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
    const facet = (label: string) => wrapper.findAllComponents(Select).find(select => select.props('ariaLabel') === label)
    facet('供应商筛选')!.vm.$emit('update:modelValue', 'deepseek')
    await nextTick()
    expect(wrapper.get('[data-testid="comparison-stub"]').text()).toBe('deepseek-flash')
    await wrapper.get('[data-testid="pricing-view-table"]').trigger('click')
    expect(wrapper.get('[data-testid="table-stub"]').text()).toBe('deepseek-flash')
    // One group has one rate: a list of one would change nothing (a zero rate as a choice: PlazaFilterBar.spec.ts).
    expect(facet('倍率筛选')).toBeUndefined()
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
