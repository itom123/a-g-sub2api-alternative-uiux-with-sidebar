import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/priceCompare'
import zh from '@/i18n/locales/zh/priceCompare'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import PriceComparisonExplorer from '../PriceComparisonExplorer.vue'
import { currencyRate } from '@/utils/currency'
import { DEFAULT_CAMERA } from '../pricingComparison'
import { group, tokenModel, tokenPricing } from './fixtures'

const wrappers: VueWrapper[] = []
function explorer(groups = [group()], locale = 'zh') {
  const i18n = createI18n({ legacy: false, locale, messages: { en: { priceCompare: en }, zh: { priceCompare: zh } } })
  const wrapper = mount(PriceComparisonExplorer, { props: { groups }, global: { plugins: [i18n] } })
  wrappers.push(wrapper)
  return wrapper
}
const byTestId = (id: string) => `[data-testid="${id}"]`

beforeEach(() => {
  currencyRate.value = null
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('PriceComparisonExplorer', () => {
  it('provides English chart instructions, labels and prices in both views', async () => {
    const wrapper = explorer([group({ models: [tokenModel({ pricing: tokenPricing({ input_price: 0, cache_read_price: null }) })] })], 'en')
    expect(wrapper.get(byTestId('comparison-chart')).attributes('aria-label')).toContain('arrows to rotate')
    expect(wrapper.get('[data-price-category="input"]').text()).toContain('$0 Free')
    expect(wrapper.get('[data-price-category="cacheRead"]').text()).toContain('Not quoted')
    await wrapper.get(byTestId('comparison-mode-2d')).trigger('click')
    expect(wrapper.get(byTestId('comparison-bars')).text()).toContain('Cache read')
    expect(wrapper.get(`${byTestId('comparison-model-search')} input`).attributes('placeholder')).toBe('Find a model, platform or group')
    expect(wrapper.text()).not.toMatch(/未提供|免费|选择模型|priceCompare\./)
  })

  it('shows exact actual USD values when FX is unavailable and reacts to shared FX', async () => {
    const wrapper = explorer([group({ rate_multiplier: 0.5 })])
    const panel = wrapper.get(byTestId('comparison-selection-panel'))
    expect(panel.get('[data-price-category="input"]').text()).toContain('$1.5')
    expect(wrapper.get(byTestId('comparison-fx-unavailable')).text()).toContain('USD')
    // Which price is compared is said beside its unit: without a rate here, with one over the panel (ModelPlazaContent.spec.ts).
    expect(wrapper.get(byTestId('comparison-fx-unavailable')).text()).toContain('标准时段 · 基础档实付价')
    expect(wrapper.text()).not.toContain('¥')
    currencyRate.value = { cnyPerUsd: 7, rateDate: '2026-12-10', source: 'test', updatedAt: '', nextRefreshAt: '' }
    await nextTick()
    expect(panel.get('[data-price-category="input"]').text()).toContain('¥10.5')
    expect(panel.get('[data-price-category="input"]').text()).toContain('USD 1.5')
    expect(panel.get('[data-price-category="input"]').attributes('data-price-usd')).toBe('1.5')
    expect(wrapper.find(byTestId('comparison-fx-unavailable')).exists()).toBe(false)
  })

  it('distinguishes free values and absent values in the chart and exact list', async () => {
    const wrapper = explorer([group({ models: [tokenModel({ pricing: tokenPricing({ input_price: 0, output_price: 1e-12, cache_read_price: null }) })] })])
    expect(wrapper.findAll('[data-price-kind="free"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-price-kind="positive"]')).toHaveLength(1)
    const panel = wrapper.get(byTestId('comparison-selection-panel'))
    expect(panel.get('[data-price-category="input"]').text()).toContain('$0 免费')
    expect(panel.get('[data-price-category="cacheRead"]').text()).toContain('未提供')
    expect(wrapper.findAll('.cmp-ribbon')).toHaveLength(0)
    await wrapper.get(byTestId('comparison-mode-2d')).trigger('click')
    expect(wrapper.get(byTestId('comparison-bars')).text()).toContain('$0 免费')
    expect(wrapper.get(byTestId('comparison-bars')).text()).toContain('未提供')
    expect(wrapper.get(byTestId('comparison-exact-data')).isVisible()).toBe(false)
    await wrapper.get(byTestId('comparison-open-exact')).trigger('click')
    expect(wrapper.get(byTestId('comparison-open-exact')).attributes('aria-expanded')).toBe('true')
    expect(wrapper.get(byTestId('comparison-exact-data')).attributes('style') ?? '').not.toContain('none')
    expect(wrapper.get(byTestId('comparison-exact-data')).text()).toContain('0.000001')
  })

  it('changes log/linear coordinates and supports the accessible 2D mode', async () => {
    const wrapper = explorer([group({ models: [tokenModel({ pricing: tokenPricing({ input_price: 1e-10, output_price: 1e-4 }) })] })])
    const original = wrapper.find('.cmp-profile').attributes('d')
    await wrapper.get(byTestId('comparison-scale-linear')).trigger('click')
    expect(wrapper.get(byTestId('comparison-chart')).attributes('data-scale')).toBe('linear')
    expect(wrapper.find('.cmp-profile').attributes('d')).not.toBe(original)
    expect(wrapper.get(byTestId('comparison-scale-linear')).attributes('aria-pressed')).toBe('true')
    await wrapper.get(byTestId('comparison-mode-2d')).trigger('click')
    expect(wrapper.find(byTestId('comparison-chart')).exists()).toBe(false)
    expect(wrapper.get(byTestId('comparison-bars')).attributes('data-scale')).toBe('linear')
    await wrapper.get(byTestId('comparison-scale-log')).trigger('click')
    expect(wrapper.get(byTestId('comparison-bars')).attributes('data-scale')).toBe('log')
  })

  it('supports keyboard orbit, zoom, and visible reset with no automatic rotation', async () => {
    const wrapper = explorer()
    const chart = wrapper.get(byTestId('comparison-chart'))
    const before = chart.attributes('data-yaw')
    const profile = wrapper.get('.cmp-profile').attributes('d')
    await chart.trigger('keydown', { key: 'ArrowRight' })
    expect(chart.attributes('data-yaw')).not.toBe(before)
    expect(wrapper.get('.cmp-profile').attributes('d')).not.toBe(profile)
    await chart.trigger('keydown', { key: 'ArrowUp' })
    expect(Number(chart.attributes('data-pitch'))).toBeGreaterThan(DEFAULT_CAMERA.pitch)
    await wrapper.get(byTestId('comparison-zoom-in')).trigger('click')
    expect(Number(chart.attributes('data-zoom'))).toBeGreaterThan(1)
    await wrapper.get(byTestId('comparison-reset')).trigger('click')
    expect(Number(chart.attributes('data-yaw'))).toBe(DEFAULT_CAMERA.yaw)
    expect(Number(chart.attributes('data-zoom'))).toBe(1)
    await chart.trigger('keydown', { key: '-' })
    expect(Number(chart.attributes('data-zoom'))).toBeLessThan(1)
    await chart.trigger('keydown', { key: 'Home' })
    expect(Number(chart.attributes('data-zoom'))).toBe(1)
  })

  it('rotates on pointer drag and stops updating after the pointer is released', async () => {
    const wrapper = explorer()
    const chart = wrapper.get(byTestId('comparison-chart'))
    const dispatch = async (type: string, props: Record<string, unknown>) => {
      const event = new Event(type, { bubbles: true })
      for (const [key, value] of Object.entries(props)) Object.defineProperty(event, key, { value })
      chart.element.dispatchEvent(event)
      await nextTick()
    }
    await dispatch('pointerdown', { button: 0, isPrimary: true, pointerId: 7, clientX: 100, clientY: 100 })
    await dispatch('pointermove', { pointerId: 7, clientX: 140, clientY: 110, pointerType: 'mouse' })
    await dispatch('pointerup', { pointerId: 7 })
    expect(Number(chart.attributes('data-yaw'))).not.toBe(DEFAULT_CAMERA.yaw)
    expect(Number(chart.attributes('data-pitch'))).not.toBe(DEFAULT_CAMERA.pitch)
    const yaw = chart.attributes('data-yaw')
    await dispatch('pointermove', { pointerId: 7, clientX: 170, clientY: 170 })
    expect(chart.attributes('data-yaw')).toBe(yaw)
  })

  it('selects exact models by focus, hover, and click with group labels always available', async () => {
    const wrapper = explorer([group(), group({ id: 2, name: '另一分组', rate_multiplier: 2 })])
    const legend = wrapper.findAll(byTestId('comparison-legend-item'))
    expect(legend).toHaveLength(2)
    const target = legend.find(item => item.text().includes('另一分组'))!
    await target.trigger('focus')
    expect(wrapper.get(byTestId('comparison-selection-panel')).text()).toContain('另一分组')
    expect(wrapper.get('[data-price-category="input"]').text()).toContain('$6')
    await legend.find(item => item !== target)!.trigger('mouseenter')
    expect(wrapper.get('[data-price-category="input"]').text()).toContain('$3')
    await target.trigger('click')
    expect(wrapper.get('[data-price-category="input"]').text()).toContain('$6')
  })

  it('searches and checks actual models, caps selection at ten, and supports clear/default', async () => {
    const wrapper = explorer([group({ models: Array.from({ length: 12 }, (_, index) => tokenModel({ name: `actual-${index}` })) })])
    expect(wrapper.findAll(byTestId('comparison-series'))).toHaveLength(6)
    await wrapper.get(`${byTestId('comparison-model-search')} input`).setValue('actual-11')
    expect(wrapper.findAll(byTestId('comparison-model-option'))).toHaveLength(1)
    await wrapper.get(`${byTestId('comparison-model-search')} input`).setValue('')
    for (const input of wrapper.findAll(byTestId('comparison-model-option'))) {
      if (!(input.element as HTMLInputElement).checked && input.attributes('disabled') == null) await input.setValue(true)
    }
    expect(wrapper.findAll(byTestId('comparison-series'))).toHaveLength(10)
    expect(wrapper.findAll(`${byTestId('comparison-model-option')}:disabled`)).toHaveLength(2)
    await wrapper.get(byTestId('comparison-selection-clear')).trigger('click')
    expect(wrapper.get(byTestId('comparison-empty')).text()).toContain('尚未选择')
    // Views and scales of nothing are not offered.
    expect(wrapper.find(byTestId('comparison-mode-2d')).exists()).toBe(false)
    expect(wrapper.find(byTestId('comparison-scale-log')).exists()).toBe(false)
    await wrapper.get(byTestId('comparison-selection-default')).trigger('click')
    expect(wrapper.findAll(byTestId('comparison-series'))).toHaveLength(6)
  })

  it('immediately reconciles selection when authorized groups change or prices are redacted', async () => {
    const wrapper = explorer([group({ models: [tokenModel(), tokenModel({ name: 'removed-secret' })] })])
    expect(wrapper.findAll(byTestId('comparison-series'))).toHaveLength(2)
    await wrapper.setProps({ groups: [group({ models: [tokenModel({ name: 'removed-secret', pricing_hidden: true }), tokenModel({ pricing: tokenPricing({ input_price: 8e-6 }) })] })] })
    expect(wrapper.findAll(byTestId('comparison-series'))).toHaveLength(1)
    expect(wrapper.text()).not.toContain('removed-secret')
    expect(wrapper.html()).not.toContain('removed-secret')
    expect(wrapper.get('[data-price-category="input"]').text()).toContain('$8')
    await wrapper.setProps({ groups: [] })
    expect(wrapper.find(byTestId('comparison-series')).exists()).toBe(false)
    expect(wrapper.find(byTestId('comparison-selection-panel')).exists()).toBe(false)
    await wrapper.setProps({ groups: [group({ id: 9, name: '新授权', models: [tokenModel({ name: 'new-model' })] })] })
    expect(wrapper.get(byTestId('comparison-selection-panel')).text()).toContain('new-model')
    expect(wrapper.text()).not.toContain('removed-secret')
  })

  it.each(['(max-width: 640px)', '(prefers-reduced-motion: reduce)'])('defaults to 2D for %s while permitting intentional 3D', async mediaQuery => {
    vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({ matches: query === mediaQuery })))
    const wrapper = explorer()
    await nextTick()
    expect(wrapper.find(byTestId('comparison-chart')).exists()).toBe(false)
    expect(wrapper.find(byTestId('comparison-bars')).exists()).toBe(true)
    await wrapper.get(byTestId('comparison-mode-3d')).trigger('click')
    expect(wrapper.find(byTestId('comparison-chart')).exists()).toBe(true)
  })
})
