import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import DialogViews from '../DialogViews.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const tabs = [{ value: 'one', label: 'One' }, { value: 'two', label: 'Two' }]

function openDialog(shown = tabs) {
  const view = ref('one')
  const host = defineComponent({
    setup: () => () => h('form', { class: 'modal-body' }, [h(DialogViews, {
      modelValue: view.value,
      'onUpdate:modelValue': (value: string) => { view.value = value },
      tabs: shown, label: 'Views', idBase: 'form'
    }, { one: () => h('input', { id: 'first' }), two: () => h('input', { id: 'second', required: true }) })])
  })
  return { wrapper: mount(host, { attachTo: document.body }), view }
}
const isShown = (wrapper: ReturnType<typeof openDialog>['wrapper'], name: string) =>
  (wrapper.get(`[data-view="${name}"]`).element as HTMLElement).style.display !== 'none'

describe('DialogViews', () => {
  it('keeps every view mounted and shows the chosen one', async () => {
    const { wrapper } = openDialog()
    expect(wrapper.findAll('input')).toHaveLength(2)
    expect([isShown(wrapper, 'one'), isShown(wrapper, 'two')]).toEqual([true, false])
    await wrapper.findAll('[role="tab"]')[1].trigger('click')
    expect([isShown(wrapper, 'one'), isShown(wrapper, 'two')]).toEqual([false, true])
    expect(wrapper.get('[data-view="two"]').attributes('aria-labelledby')).toBe('form-tab-two')
  })

  it('opens the view of a field the browser rejects', async () => {
    const { wrapper, view } = openDialog()
    const form = wrapper.element as HTMLFormElement
    expect(form.reportValidity()).toBe(false)
    await nextTick()
    expect(view.value).toBe('two')
    expect(isShown(wrapper, 'two')).toBe(true)
  })

  it('marks the tab of a view with a rejected field until the field is right', async () => {
    const { wrapper } = openDialog()
    const tab = (index: number) => wrapper.findAll('[role="tab"]')[index].text()
    expect((wrapper.element as HTMLFormElement).reportValidity()).toBe(false)
    await nextTick()
    await wrapper.findAll('[role="tab"]')[0].trigger('click')
    expect([tab(0), tab(1)]).toEqual(['One', 'Twoadmin.groups.views.invalid'])
    expect(wrapper.findAll('[role="tab"]')[1].find('.badge-danger').exists()).toBe(true)
    await wrapper.get('#first').setValue('elsewhere')
    expect(tab(1)).toContain('admin.groups.views.invalid')
    await wrapper.get('#second').setValue('right')
    expect(tab(1)).toBe('Two')
  })

  it('fills the window on a phone, where the dialog is the window', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 767px)' }))
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(746)
    const { wrapper } = openDialog()
    await nextTick()
    expect((wrapper.get('.dialog-views').element as HTMLElement).style.minHeight).toBe('746px')
  })

  it('draws no tabs for a single view', () => {
    const { wrapper } = openDialog(tabs.slice(0, 1))
    expect(wrapper.find('[role="tab"]').exists()).toBe(false)
    expect(wrapper.get('[data-view="one"]').attributes('role')).toBeUndefined()
  })
})
