import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '../RecordTime.vue'
import SelectionBand from '../SelectionBand.vue'
import UserFilterChooser from '../user/UserFilterChooser.vue'

vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh' } }),
}))

describe('the parts every admin list shares', () => {
  it('lets a long address turn after its joints and leaves its text untouched', () => {
    const address = 'first.last@department.example'
    const wrapper = mount({ components: { BreakingText }, template: `<p><BreakingText text="${address}" /></p>` })
    expect(wrapper.text()).toBe(address)
    expect(wrapper.findAll('wbr')).toHaveLength(3)
    expect(mount({ components: { BreakingText }, template: '<p><BreakingText text="plain" /></p>' }).findAll('wbr')).toHaveLength(0)
  })

  it('stands the day over the hour, on one line when asked, and says what is missing', () => {
    const value = '2026-12-07T10:05:09Z'
    const lines = mount(RecordTime, { props: { value } })
    expect(lines.get('time').attributes('datetime')).toBe(value)
    expect(lines.findAll('span').length).toBeGreaterThan(1)
    // The seconds wait in the title.
    expect(lines.get('time').attributes('title')).toContain(':09')
    expect(lines.text()).not.toContain(':09')
    expect(mount(RecordTime, { props: { value, line: true } }).text()).not.toContain(':09')
    expect(mount(RecordTime, { props: { value: null } }).text()).toBe('—')
    expect(mount(RecordTime, { props: { value: null, none: 'never' } }).text()).toBe('never')
  })

  it('counts a selection, offers its acts and lets go of it last', async () => {
    const wrapper = mount(SelectionBand, { props: { label: '2 chosen' }, slots: { default: '<button class="btn">act</button>' } })
    expect(wrapper.get('[role="status"]').text()).toBe('2 chosen')
    const buttons = wrapper.findAll('button')
    expect(buttons.at(-1)!.attributes('data-test')).toBe('clear-selection')
    await buttons.at(-1)!.trigger('click')
    expect(wrapper.emitted('clear')).toHaveLength(1)
  })

  it('offers the built-in and the own filters and reports the one pressed', async () => {
    const wrapper = mount(UserFilterChooser, {
      props: { builtIn: [{ key: 'role', name: 'Role' }], own: [{ key: 'attr_4', name: 'Company' }], visible: new Set(['role']) },
      global: { stubs: { Teleport: true } },
    })
    await wrapper.get('[data-testid="users-filter-toggle"]').trigger('click')
    const items = wrapper.findAll('[role="menuitemcheckbox"]')
    expect(items.map(item => [item.text(), item.attributes('aria-checked')])).toEqual([['Role', 'true'], ['Company', 'false']])
    await items[1].trigger('click')
    expect(wrapper.emitted('toggle')).toEqual([['attr_4']])
  })
})
