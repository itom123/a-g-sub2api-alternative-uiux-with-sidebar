import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import Select from '../Select.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof mount>
afterEach(() => { wrapper?.unmount(); document.body.innerHTML = '' })

async function press(key: string) {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await nextTick()
}

async function open(searchable: boolean | 'auto' = 'auto') {
  wrapper = mount(Select, {
    attachTo: document.body,
    props: { modelValue: 'alpha', searchable, options: [
      { value: 'alpha', label: 'Alpha' },
      { value: 'disabled', label: 'Disabled', disabled: true },
      { value: 'beta', label: 'Beta' },
    ] },
  })
  wrapper.get<HTMLButtonElement>('button').element.focus()
  await press('ArrowDown')
  await nextTick()
}

describe('Select keyboard focus', () => {
  it.each([false, 'auto'] as const)('selects an enabled option without a search input (%s)', async (searchable) => {
    await open(searchable)
    expect(document.activeElement).toBe(document.querySelector('[role="listbox"]'))
    await press('ArrowDown')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(wrapper.get('button').element)
  })

  it('allows Escape to close a non-searchable dropdown and restore trigger focus', async () => {
    await open(false)
    await press('Escape')
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(wrapper.get('button').element)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps focus in the search input when search is enabled', async () => {
    await open(true)
    expect(document.activeElement).toBe(document.querySelector('.select-search-input'))
    await press('ArrowDown')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
  })
})

it('announces active options and selects the last enabled item with Space', async () => {
  await open(false)
  const list = document.querySelector('[role="listbox"]')!
  const active = () => document.getElementById(list.getAttribute('aria-activedescendant')!)?.textContent
  expect(wrapper.get('button').attributes('aria-controls')).toBe(list.id)
  await press('End')
  expect(active()).toContain('Beta')
  await press('Home')
  expect(active()).toContain('Alpha')
  await press('End')
  await press(' ')
  expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
})

it('closes on Tab, releases its outside listener, and keeps clear separate from opening', async () => {
  const add = vi.spyOn(document, 'addEventListener')
  const remove = vi.spyOn(document, 'removeEventListener')
  try {
    await open(true)
    const listener = add.mock.calls.find(([event]) => event === 'pointerdown')?.[1]
    expect(listener).toBeTypeOf('function')
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
    expect(document.activeElement?.getAttribute('aria-activedescendant')).toBe(document.querySelector('[role="option"]')?.id)
    await press('Tab')
    expect(remove).toHaveBeenCalledWith('pointerdown', listener, true)
    expect(document.activeElement).toBe(wrapper.get('button').element)
    await wrapper.setProps({ clearable: true })
    expect(wrapper.find('button button').exists()).toBe(false)
    await wrapper.get('button.select-clear').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
  } finally {
    add.mockRestore()
    remove.mockRestore()
  }
})
