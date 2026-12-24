import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import SetSection from '../SetSection.vue'

describe('SetSection', () => {
  it('names its region and shows no fold control unless it can fold', () => {
    const wrapper = mount(SetSection, { props: { title: 'Limits' }, slots: { default: '<input class="field">' } })
    const heading = wrapper.get('h3')
    expect(heading.text()).toBe('Limits')
    expect(wrapper.get('section').attributes('aria-labelledby')).toBe(heading.attributes('id'))
    expect(wrapper.find('[data-fold]').exists()).toBe(false)
    expect(wrapper.get('.field').isVisible()).toBe(true)
  })

  it('folds and unfolds under one named control', async () => {
    const wrapper = mount(SetSection, { attachTo: document.body, props: { title: 'Advanced', open: false, 'onUpdate:open': (open: boolean | undefined) => wrapper.setProps({ open }) }, slots: { default: '<input class="field">' } })
    const fold = wrapper.get('[data-fold]')
    expect(fold.attributes('aria-expanded')).toBe('false')
    expect(fold.attributes('aria-labelledby')).toBe(wrapper.get('h3').attributes('id'))
    expect(wrapper.get('.field').isVisible()).toBe(false)
    await fold.trigger('click')
    expect(fold.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('.field').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('opens itself when a field inside stops the form from being sent', async () => {
    const wrapper = mount(SetSection, { attachTo: document.body, props: { title: 'Advanced', open: false, 'onUpdate:open': (open: boolean | undefined) => wrapper.setProps({ open }) }, slots: { default: '<input class="field" required>' } })
    ;(wrapper.get('.field').element as HTMLInputElement).checkValidity()
    await nextTick()
    expect(wrapper.get('.field').isVisible()).toBe(true)
    wrapper.unmount()
  })
})
