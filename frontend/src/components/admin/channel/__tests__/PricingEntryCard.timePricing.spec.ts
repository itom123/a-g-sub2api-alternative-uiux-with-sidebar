import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PricingEntryCard from '../PricingEntryCard.vue'
import type { PricingFormEntry } from '../types'
import channelsAPI from '@/api/admin/channels'

vi.mock('@/api/admin/channels', () => ({
  default: { getModelDefaultPricing: vi.fn() },
}))

vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

// The card's own bands and tabs are real; the fields that bring their own behaviour are stand-ins.
type CardProps = InstanceType<typeof PricingEntryCard>['$props']
const mountCard = (props: CardProps) => mount(PricingEntryCard, {
  props,
  global: { stubs: { Select: true, CurrencyInput: true, IntervalRow: true, ModelTagInput: true, TimePricingSection: true, ReferencePricePreview: true, Icon: true } },
})

function createEntry(billingMode: PricingFormEntry['billing_mode'] = 'token'): PricingFormEntry {
  return {
    models: [],
    billing_mode: billingMode,
    input_price: null,
    output_price: null,
    cache_write_price: null,
    cache_read_price: null,
    fast_multiplier: null,
    flex_multiplier: null,
    ultrafast_multiplier: null,
    reasoning_effort_multipliers: null,
    image_input_price: null,
    image_output_price: null,
    per_request_price: null,
    intervals: [],
    time_pricing: {
      timezone: 'Asia/Shanghai',
      weekdays_only: false,
      periods: [{ start_time: '09:00', end_time: '12:00', multiplier: '2.00' }],
    },
  }
}

describe('a folded price card', () => {
  it('says that a range in it has no price, as its tab does once it is open', async () => {
    const range = { min_tokens: 0, max_tokens: null, tier_label: '', input_price: null, output_price: null, cache_write_price: null, cache_read_price: null, input_multiplier: null, output_multiplier: null, cache_write_multiplier: null, cache_read_multiplier: null, per_request_price: null, sort_order: 0 }
    const wrapper = mountCard({ entry: { ...createEntry(), models: ['gpt-fixture'], intervals: [range] } })
    const name = () => wrapper.get('.price-entry-name button')
    expect(name().attributes('aria-expanded')).toBe('false')
    expect(name().get('.badge-warning').text()).toBe('admin.channels.form.noPriceYet')
    await name().trigger('click')
    expect(name().find('.badge-warning').exists()).toBe(false)
    expect(wrapper.get('[role="tab"][data-value="intervals"]').find('.badge-warning').exists()).toBe(true)
    await wrapper.setProps({ entry: { ...createEntry(), models: ['gpt-fixture'], intervals: [{ ...range, input_price: 1 }] } })
    expect(wrapper.find('.ag-view-tab-alert').exists()).toBe(false)
  })
})

describe('PricingEntryCard time pricing visibility', () => {
  it('is hidden by default', () => {
    const wrapper = mountCard({ entry: createEntry() })

    expect(wrapper.findComponent({ name: 'TimePricingSection' }).exists()).toBe(false)
  })

  it('is shown for token pricing when explicitly enabled', () => {
    const wrapper = mountCard({ entry: createEntry(), enableTimePricing: true })

    expect(wrapper.findComponent({ name: 'TimePricingSection' }).exists()).toBe(true)
  })

  it('is hidden for non-token pricing even when explicitly enabled', () => {
    const wrapper = mountCard({ entry: createEntry('per_request'), enableTimePricing: true })

    expect(wrapper.findComponent({ name: 'TimePricingSection' }).exists()).toBe(false)
  })

  it('clears time periods when changing billing mode', () => {
    const entry = createEntry()
    const wrapper = mountCard({ entry, enableTimePricing: true })

    wrapper.findComponent({ name: 'Select' }).vm.$emit('update:modelValue', 'image')

    expect(wrapper.emitted('update')?.[0]?.[0]).toEqual({
      ...entry,
      billing_mode: 'image',
      intervals: [],
      time_pricing: { timezone: 'Asia/Shanghai', weekdays_only: false, periods: [] },
    })
    expect(entry.time_pricing.periods).toHaveLength(1)
  })
})

describe('PricingEntryCard request multipliers', () => {
  it('shows Fast and Flex controls only when explicitly enabled', () => {
    const hidden = mountCard({ entry: createEntry() })
    expect(hidden.text()).not.toContain('admin.channels.form.fastMultiplier')

    const shown = mountCard({ entry: createEntry(), enableTierMultipliers: true })
    expect(shown.text()).toContain('admin.channels.form.fastMultiplier')
    expect(shown.text()).toContain('admin.channels.form.flexMultiplier')
    expect(shown.text()).toContain('admin.channels.form.reasoningEffortMultipliers')
  })

  it.each(['token', 'per_request', 'image', 'video'] as const)('supports every reasoning level for %s pricing and account statistics', billingMode => {
    const wrapper = mountCard({ entry: createEntry(billingMode) })
    expect(wrapper.findAll('[data-reasoning-effort]').map(input => input.attributes('data-reasoning-effort')))
      .toEqual(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
  })

  it('edits levels independently, then clears individual and all overrides', async () => {
    const entry = { ...createEntry(), reasoning_effort_multipliers: { high: 1.5, max: 3 } }
    const wrapper = mountCard({ entry })
    const update = () => wrapper.emitted('update')!.at(-1)![0] as PricingFormEntry

    await wrapper.get('[data-reasoning-effort="high"]').setValue('0.75')
    expect(update().reasoning_effort_multipliers).toEqual({ high: '0.75', max: 3 })
    expect(entry.reasoning_effort_multipliers.high).toBe(1.5)
    await wrapper.setProps({ entry: update() })

    await wrapper.get('[data-reasoning-effort="max"]').setValue('')
    expect(update().reasoning_effort_multipliers).toEqual({ high: '0.75' })
    await wrapper.setProps({ entry: update() })

    await wrapper.get('[data-testid="reasoning-effort-multipliers"] button').trigger('click')
    expect(update().reasoning_effort_multipliers).toBeNull()
    await wrapper.setProps({ entry: update() })
    expect(wrapper.get<HTMLInputElement>('[data-reasoning-effort="high"]').element.value).toBe('')
  })

  it('clearing the last configured level restores default billing', async () => {
    const wrapper = mountCard({ entry: { ...createEntry(), reasoning_effort_multipliers: { max: 3 } } })
    await wrapper.get('[data-reasoning-effort="max"]').setValue('')
    expect((wrapper.emitted('update')![0][0] as PricingFormEntry).reasoning_effort_multipliers).toBeNull()
  })

  it('marks invalid multipliers and shows a validation error', () => {
    const wrapper = mountCard({ entry: { ...createEntry(), reasoning_effort_multipliers: { high: 0, max: 2 } } })
    expect(wrapper.get('[data-reasoning-effort="high"]').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[data-reasoning-effort="max"]').attributes('aria-invalid')).toBe('false')
    expect(wrapper.get('[role="alert"]').text()).toContain('reasoningEffortMultiplierPositive')
  })

  it('does not assign a model-specific multiplier to Fable', () => {
    const wrapper = mountCard({ entry: { ...createEntry(), models: ['claude-fable-5-1'] } })
    expect(wrapper.get<HTMLInputElement>('[data-reasoning-effort="max"]').element.value).toBe('')
    expect(wrapper.get('[data-reasoning-effort="max"]').attributes('placeholder'))
      .toBe('admin.channels.form.reasoningEffortMultiplierDefault')
  })

  it('keeps custom effort multipliers when auto-filling model token prices', async () => {
    vi.mocked(channelsAPI.getModelDefaultPricing).mockResolvedValue({
      found: true, input_price: 3e-6, output_price: 15e-6,
    })
    const wrapper = mountCard({ entry: { ...createEntry(), reasoning_effort_multipliers: { high: 0.5 } } })
    wrapper.findComponent({ name: 'ModelTagInput' }).vm.$emit('update:models', ['example-model'])
    await flushPromises()
    expect(wrapper.emitted('update')!.at(-1)![0]).toMatchObject({
      models: ['example-model'], input_price: 3, output_price: 15,
      reasoning_effort_multipliers: { high: 0.5 },
    })
  })
})
