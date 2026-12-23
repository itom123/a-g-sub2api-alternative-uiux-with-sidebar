import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CommandPalette from '../CommandPalette.vue'
import { closePalette, openPalette, paletteEntries, paletteOpen } from '@/navigation/palette'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/composables/useModalScrollLock', () => ({ useModalScrollLock: () => {} }))

enableAutoUnmount(afterEach)

const render = () => mount(CommandPalette, { attachTo: document.body, global: { stubs: { Icon: true } } })
const input = () => document.querySelector<HTMLInputElement>('.ag-palette-input')!
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const key = (target: EventTarget, name: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))

beforeEach(() => {
  push.mockReset()
  closePalette()
  paletteEntries.value = [
    { path: '/keys', label: 'API keys', section: 'connect', view: 'customer' },
    { path: '/usage', label: 'Usage records', section: 'usage', view: 'customer' },
    { path: '/purchase', label: 'Top up & plans', section: 'wallet', view: 'customer' },
    { path: '/model-plaza', query: { embedded: '1' }, label: 'Model plaza', section: 'connect', view: 'customer' },
  ]
})

describe('CommandPalette', () => {
  it('opens with Ctrl+K, focuses the search field and closes with Escape', async () => {
    render()
    key(document, 'k', { ctrlKey: true })
    await nextTick(); await nextTick()
    expect(paletteOpen.value).toBe(true)
    expect(document.activeElement).toBe(input())
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true')
    key(input(), 'Escape')
    await nextTick()
    expect(paletteOpen.value).toBe(false)
  })

  it('leaves Enter, Escape and arrow keys to the input method while composing', async () => {
    render()
    openPalette()
    await flushPromises()
    const selected = input().getAttribute('aria-activedescendant')
    for (const name of ['ArrowDown', 'Enter', 'Escape']) {
      expect(key(input(), name, { isComposing: true })).toBe(true)
      await nextTick()
    }
    expect(paletteOpen.value).toBe(true)
    expect(push).not.toHaveBeenCalled()
    expect(input().getAttribute('aria-activedescendant')).toBe(selected)
  })

  it('filters by label and opens the highlighted page with the arrow keys and Enter', async () => {
    render()
    openPalette()
    await nextTick(); await nextTick()
    input().value = 'u'
    input().dispatchEvent(new Event('input'))
    await nextTick()
    expect(options().map((option) => option.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Usage records'), expect.stringContaining('Top up & plans')]))
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true')
    key(input(), 'ArrowDown')
    await nextTick()
    expect(options()[1]!.getAttribute('aria-selected')).toBe('true')
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1]!.id)
    key(input(), 'Enter')
    await flushPromises()
    expect(push).toHaveBeenCalledTimes(1)
    expect(paletteOpen.value).toBe(false)
  })

  it('keeps query parameters when opening an embedded page and shows an empty state', async () => {
    render()
    openPalette()
    await nextTick(); await nextTick()
    input().value = 'plaza'
    input().dispatchEvent(new Event('input'))
    await nextTick()
    key(input(), 'Enter')
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ path: '/model-plaza', query: { embedded: '1' } })
    openPalette()
    await nextTick(); await nextTick()
    input().value = 'nothing-matches'
    input().dispatchEvent(new Event('input'))
    await nextTick()
    expect(options()).toHaveLength(0)
    expect(document.querySelector('.ag-palette-empty')?.textContent).toContain('nav.palette.empty')
  })

  it('leaves Ctrl+K to another open dialog', async () => {
    render()
    const other = document.createElement('div')
    other.setAttribute('aria-modal', 'true')
    document.body.appendChild(other)
    key(document, 'k', { ctrlKey: true })
    await nextTick()
    expect(paletteOpen.value).toBe(false)
    other.remove()
  })
})
