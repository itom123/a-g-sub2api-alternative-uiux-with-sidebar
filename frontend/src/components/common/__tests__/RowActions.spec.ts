import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import RowActions, { type RowActionItem } from '../RowActions.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

const FloatingMenuStub = {
  props: ['open', 'anchor', 'role', 'label'],
  template: '<div v-if="open" :role="role" :aria-label="label"><slot /></div>',
}

function action(key: string, extra: Partial<RowActionItem> = {}): RowActionItem {
  return { key, icon: 'edit', label: `Label ${key}`, onSelect: vi.fn(), ...extra }
}

function mountRail(props: Record<string, unknown>) {
  return mount(RowActions, { props: props as never, global: { stubs: { FloatingMenu: FloatingMenuStub } } })
}

// The peer row-action rail (owner, 7 December 2026): Groups-standard icons with the label as tooltip and name on a
// table row; named actions and a More menu on a phone card.
describe('RowActions', () => {
  it('renders one icon per action with its label as tooltip and accessible name, never as a caption', () => {
    const wrapper = mountRail({ actions: [action('a'), false, action('b', { tone: 'danger', title: 'Why not' })] })
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    expect(buttons.map(button => button.attributes('aria-label'))).toEqual(['Label a', 'Label b'])
    expect(buttons.map(button => button.attributes('title'))).toEqual(['Label a', 'Why not'])
    expect(buttons[1].attributes('data-tone')).toBe('danger')
    expect(wrapper.text()).toBe('')
  })

  it('keeps an unavailable or busy action in place, disabled, and says it is busy', async () => {
    const onSelect = vi.fn()
    const wrapper = mountRail({ actions: [action('a', { disabled: true, onSelect }), action('b', { busy: true })] })
    const [disabled, busy] = wrapper.findAll('button')
    expect(disabled.attributes('disabled')).toBeDefined()
    expect(busy.attributes('disabled')).toBeDefined()
    expect(busy.attributes('aria-busy')).toBe('true')
    await disabled.trigger('click')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('passes the click to the action, so a page menu can anchor on the button', async () => {
    const onSelect = vi.fn()
    const wrapper = mountRail({ actions: [action('more', { haspopup: true, expanded: true, onSelect })] })
    const button = wrapper.get('button')
    expect(button.attributes('aria-haspopup')).toBe('menu')
    expect(button.attributes('aria-expanded')).toBe('true')
    await button.trigger('click')
    expect(onSelect).toHaveBeenCalledWith(expect.any(MouseEvent))
  })

  it('names the first actions on a phone card and folds the rest into a named More menu', async () => {
    const third = vi.fn()
    const wrapper = mountRail({ mobile: true, actions: [action('a'), action('b'), action('c', { onSelect: third, tone: 'danger' }), action('d'), action('own', { haspopup: true })] })
    const shown = wrapper.findAll('.ag-row-actions > button').map(button => button.text())
    expect(shown).toEqual(['Label a', 'Label b', 'Label own'])
    await wrapper.get('[data-testid="row-actions-more"]').trigger('click')
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items.map(item => item.text())).toEqual(['Label c', 'Label d'])
    await items[0].trigger('click')
    expect(third).toHaveBeenCalled()
    expect(wrapper.findAll('[role="menuitem"]')).toHaveLength(0)
  })

  it('does not hide a single leftover action behind a menu of one', () => {
    const wrapper = mountRail({ mobile: true, actions: [action('a'), action('b'), action('c')] })
    expect(wrapper.find('[data-testid="row-actions-more"]').exists()).toBe(false)
    expect(wrapper.findAll('button').map(button => button.text())).toEqual(['Label a', 'Label b', 'Label c'])
  })

  it('renders nothing when no action applies', () => {
    const wrapper = mountRail({ actions: [false, null] })
    expect(wrapper.find('[data-testid="row-actions"]').exists()).toBe(false)
  })
})

it('tells its table when the actions are said in words, and takes it back', async () => {
  const wrapper = mount({
    components: { RowActions }, props: ['words'], setup: () => ({ actions: [action('a')] }),
    template: '<table><tbody><tr v-for="n in 2" :key="n"><td><RowActions :actions="actions" :words="words" /></td></tr></tbody></table>',
  }, { props: { words: true } })
  await wrapper.vm.$nextTick()
  expect(wrapper.attributes()).toHaveProperty('data-action-words')
  await wrapper.setProps({ words: false })
  expect(wrapper.attributes()).not.toHaveProperty('data-action-words')
})
