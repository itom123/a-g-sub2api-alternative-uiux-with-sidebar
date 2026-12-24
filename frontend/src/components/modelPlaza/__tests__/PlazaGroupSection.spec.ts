import { catalogI18n } from '@/__tests__/catalogI18n'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PlazaGroupSection from '../PlazaGroupSection.vue'
import PlazaModelPricingTable from '../PlazaModelPricingTable.vue'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'

vi.mock('@/stores/modelStatus', () => ({ useModelStatusStore: () => ({ channels: [], channelsUpdatedAt: '', filter: { groupIds: [] }, monitorEnabled: false, findModel: () => undefined }) }))


vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ cachedPublicSettings: null })
}))

function ladderModel(tiers: number): PlazaModel {
  const intervals = Array.from({ length: tiers }, (_, i) => ({
    min_tokens: i * 272000,
    max_tokens: i === tiers - 1 ? null : (i + 1) * 272000,
    tier_label: '',
    input_price: 5e-6,
    output_price: 3e-5,
    cache_write_price: null,
    cache_read_price: null,
    per_request_price: null
  }))
  return {
    name: 'gpt-5.6-sol',
    platform: 'openai',
    pricing: {
      billing_mode: 'token',
      input_price: 5e-6,
      output_price: 3e-5,
      cache_write_price: null,
      cache_read_price: null,
      image_input_price: null,
      image_output_price: null,
      per_request_price: null,
      intervals: []
    },
    official_pricing: {
      input_price: 5e-6,
      output_price: 3e-5,
      cache_write_price: null,
      cache_read_price: null,
      intervals
    }
  }
}

function group(overrides: Partial<ModelPlazaGroup> = {}): ModelPlazaGroup {
  return {
    id: 1,
    name: 'g',
    description: '',
    platform: 'openai',
    subscription_type: 'standard',
    rate_multiplier: 1,
    peak_rate_enabled: false,
    peak_start: '',
    peak_end: '',
    peak_rate_multiplier: 1,
    is_exclusive: false,
    image_rate_independent: false,
    image_rate_multiplier: 1,
    video_rate_independent: false,
    video_rate_multiplier: 1,
    long_context_pricing_enabled: true,
    models: [ladderModel(2)],
    ...overrides
  }
}

function mountSection(g: ModelPlazaGroup) {
  return mount(PlazaGroupSection, {
    props: { group: g },
    global: {
      plugins: [catalogI18n()],
      stubs: {
        RouterLink: true,
        Icon: true,
        PlazaModelPricingTable: true
      }
    }
  })
}

const NOTE = 'modelPlaza.detail.longContextDisabledNote'

describe('PlazaGroupSection 长上下文说明', () => {
  it('shows subscription quotas as whole CNY and exposes the actual reasoning cap', () => {
    const wrapper = mountSection(group({ subscription_type: 'subscription', daily_limit_usd: 12.6, weekly_limit_usd: null, monthly_limit_usd: 100.4, max_reasoning_effort: 'xhigh', reasoning_effort_over_limit: 'downgrade', rpm_limit: 30 }))
    expect(wrapper.text()).toContain('日 ¥13／月 ¥100')
    expect(wrapper.text()).toContain('推理上限：更高；超出降级')
    expect(wrapper.text()).toContain('30 次／分钟')
  })
  it('keeps a zero quota visible and omits unconfigured limit boilerplate', () => {
    const wrapper = mountSection(group({ weekly_limit_usd: 0 }))
    expect(wrapper.text()).toContain('额度：周 ¥0')
    expect(wrapper.text()).not.toContain('不设分组上限')
    expect(wrapper.text()).not.toContain('模型目录')
  })
  it('passes video-specific rates to the pricing table', () => {
    const wrapper = mountSection(group({ video_rate_independent: true, video_rate_multiplier: 0 }))
    expect(wrapper.findComponent(PlazaModelPricingTable).props()).toMatchObject({
      videoRateIndependent: true,
      videoRateMultiplier: 0
    })
    wrapper.unmount()
  })
  it('分组关闭阶梯且组内有官方阶梯模型时显示说明', () => {
    const wrapper = mountSection(group({ long_context_pricing_enabled: false }))
    expect(wrapper.text()).toContain(NOTE)
  })

  it('分组开启阶梯时不显示', () => {
    const wrapper = mountSection(group({ long_context_pricing_enabled: true }))
    expect(wrapper.text()).not.toContain(NOTE)
  })

  it('分组关闭但没有官方阶梯模型时不显示', () => {
    const wrapper = mountSection(
      group({ long_context_pricing_enabled: false, models: [ladderModel(1)] })
    )
    expect(wrapper.text()).not.toContain(NOTE)
  })

  it('旧后端缺少开关字段时不显示', () => {
    const g = group()
    delete (g as Partial<ModelPlazaGroup>).long_context_pricing_enabled
    const wrapper = mountSection(g)
    expect(wrapper.text()).not.toContain(NOTE)
  })
})

describe('PlazaGroupSection title card', () => {
  it('says the rate once: the group rate, or the personal one beside the struck-out group rate', () => {
    const plain = mountSection(group({ rate_multiplier: 0.25 }))
    expect(plain.get('.pricing-group-rate').text()).toBe('分组倍率0.25×')
    expect(plain.find('.pricing-group-rate s').exists()).toBe(false)
    const personal = mountSection(group({ rate_multiplier: 1, user_rate_multiplier: 0.8 }))
    expect(personal.get('.pricing-group-rate s').text()).toBe('1×')
    expect(personal.get('.pricing-group-rate strong').text()).toBe('0.8×')
    expect(personal.get('.pricing-group-rate').text()).toContain('个人倍率')
  })
  it('opens the reference prices of its table, and offers that only where there are any', async () => {
    const wrapper = mountSection(group())
    const toggle = wrapper.get('button[aria-expanded]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.findComponent(PlazaModelPricingTable).props('reference')).toBe(false)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findComponent(PlazaModelPricingTable).props('reference')).toBe(true)
    await toggle.trigger('click')
    expect(wrapper.findComponent(PlazaModelPricingTable).props('reference')).toBe(false)
    const none = mountSection(group({ models: [{ ...ladderModel(1), official_pricing: null }] }))
    expect(none.find('button[aria-expanded]').exists()).toBe(false)
  })
})

describe('PlazaGroupSection 高峰配置传递', () => {
  it('分组启用高峰时把窗口描述与倍率传给价格表', () => {
    const wrapper = mountSection(
      group({
        subscription_type: 'subscription',
        peak_rate_enabled: true,
        peak_start: '14:00',
        peak_end: '18:00',
        peak_rate_multiplier: 1.5
      })
    )
    const table = wrapper.findComponent(PlazaModelPricingTable)
    // appStore mock 无 server_utc_offset,窗口描述不带时区标注
    expect(table.props('peakWindow')).toBe('14:00-18:00 ×1.5')
    expect(table.props('peakRateMultiplier')).toBe(1.5)
  })

  it('分组未启用高峰时窗口描述为空串', () => {
    const wrapper = mountSection(group())
    expect(wrapper.findComponent(PlazaModelPricingTable).props('peakWindow')).toBe('')
  })
})
