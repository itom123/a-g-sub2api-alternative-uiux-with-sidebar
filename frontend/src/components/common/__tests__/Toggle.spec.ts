import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import Toggle from '../Toggle.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key === 'common.enabled' ? 'Enabled' : 'Disabled' }) }))

describe('Toggle', () => {
  it('names both states and emits a reversible change', async () => {
    const wrapper = mount(Toggle, { props: { modelValue: false } })
    expect(wrapper.get('[role=switch]').attributes('aria-checked')).toBe('false')
    expect(wrapper.text()).toContain('Disabled')
    await wrapper.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
    await wrapper.setProps({ modelValue: true })
    expect(wrapper.text()).toContain('Enabled')
    expect(wrapper.get('[role=switch]').attributes('aria-checked')).toBe('true')
    await wrapper.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true], [false]])
  })
})

it('keeps the setting name stable for compact, disabled, and nullable switches', async () => {
  const wrapper = mount(Toggle, {
    props: { modelValue: null, compact: true },
    attrs: { disabled: true, 'aria-label': 'Spend alert' }
  })
  expect(wrapper.text()).toBe('')
  expect(wrapper.attributes('aria-checked')).toBe('false')
  await wrapper.trigger('click')
  expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  await wrapper.setProps({ modelValue: true })
  expect(wrapper.attributes('aria-label')).toBe('Spend alert')
  expect(wrapper.attributes('aria-checked')).toBe('true')
})

it('keeps the supplied label beside the same track as the default label', () => {
  const wrapper = mount(Toggle, { props: { modelValue: true }, slots: { default: 'Model A' } })
  expect(wrapper.get('.ag-switch-label').text()).toBe('Model A')
  expect(wrapper.find('.ag-switch-track').exists()).toBe(true)
})

it('names the row it stands in, for the stylesheet, until it leaves', async () => {
  const wrapper = mount({ components: { Toggle }, props: ['on'], template: '<div><p>Name</p><Toggle v-if="on" :model-value="true" /></div>' }, { props: { on: true } })
  expect(wrapper.attributes()).toHaveProperty('data-switch-row')
  await wrapper.setProps({ on: false })
  expect(wrapper.attributes()).not.toHaveProperty('data-switch-row')
})
