import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'

import FloatingMenu from '../FloatingMenu.vue'

const originalInnerWidth = window.innerWidth

// A toolbar button with its menu, the way the table pages use it.
const Harness = defineComponent({
  components: { FloatingMenu },
  setup() {
    const open = ref(false)
    const anchor = ref<HTMLElement | null>(null)
    const picked = ref<string[]>([])
    return { open, anchor, picked }
  },
  template: `
    <div>
      <div ref="anchor" class="relative">
        <button type="button" data-test="trigger" @click="open = !open">Columns</button>
        <FloatingMenu v-model:open="open" :anchor="anchor" role="menu" label="Columns" data-test="menu" class="menu-look">
          <button v-for="name in ['Name', 'Email', 'Balance']" :key="name" type="button" role="menuitemcheckbox" :data-test="name" @click="picked.push(name)">{{ name }}</button>
        </FloatingMenu>
      </div>
      <button type="button" data-test="elsewhere">Elsewhere</button>
    </div>
  `
})

let unmount: (() => void) | undefined

const openMenu = async () => {
  const wrapper = mount(Harness, { attachTo: document.body })
  unmount = () => wrapper.unmount()
  await wrapper.get('[data-test="trigger"]').trigger('click')
  await nextTick()
  return wrapper
}

const panel = () => document.body.querySelector<HTMLElement>('[data-test="menu"]')

afterEach(() => {
  unmount?.()
  unmount = undefined
  document.body.innerHTML = ''
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
  vi.restoreAllMocks()
})

describe('FloatingMenu', () => {
  it('renders into body with the caller\'s look, its role and label, placed inside the screen', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 116, y: 165, left: 116, right: 156, top: 165, bottom: 201, width: 40, height: 36, toJSON: () => ({}) })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('ag-floating-menu') ? 240 : 0
    })
    await openMenu()

    const menu = panel()
    expect(menu?.parentElement).toBe(document.getElementById('ag-layer'))
    // Last in body, so that opening it restyles nothing else (utils/floatingLayer.ts).
    expect(document.body.lastElementChild).toBe(menu?.parentElement)
    expect(menu?.classList.contains('menu-look')).toBe(true)
    expect(menu?.getAttribute('role')).toBe('menu')
    expect(menu?.getAttribute('aria-label')).toBe('Columns')
    expect(menu?.style.position).toBe('fixed')
    // right-aligned to a trigger ending at 156 it would start at -84; it starts at the 12px inset instead
    expect(menu?.style.left).toBe('12px')
    expect(menu?.style.width).toBe('240px')
  })

  it('stays open while items are picked, even with a page-level outside-click handler', async () => {
    const wrapper = await openMenu()
    const pageHandler = vi.fn()
    document.addEventListener('click', pageHandler)

    panel()!.querySelector<HTMLElement>('[data-test="Email"]')!.click()
    await nextTick()

    expect(wrapper.vm.picked).toEqual(['Email'])
    expect(wrapper.vm.open).toBe(true)
    expect(pageHandler).not.toHaveBeenCalled()
    document.removeEventListener('click', pageHandler)
  })

  it('closes on a press outside, but not on its own trigger or inside', async () => {
    const wrapper = await openMenu()

    panel()!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    wrapper.get('[data-test="trigger"]').element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.vm.open).toBe(true)

    wrapper.get('[data-test="elsewhere"]').element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.vm.open).toBe(false)
    expect(panel()).toBeNull()
  })

  it('closes on Escape and returns focus to the trigger without closing anything around it', async () => {
    const wrapper = await openMenu()
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    panel()!.querySelector<HTMLElement>('[data-test="Name"]')!.focus()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()

    expect(wrapper.vm.open).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-test="trigger"]').element)
    expect(outer).not.toHaveBeenCalled()
    window.removeEventListener('keydown', outer)
  })

  it('moves through items with the arrow keys and leaves with Tab', async () => {
    const wrapper = await openMenu()
    const items = Array.from(panel()!.querySelectorAll<HTMLElement>('button'))
    items[0]!.focus()

    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(items[1])
    items[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(items[2])
    items[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(items[0])

    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    await nextTick()
    expect(wrapper.vm.open).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-test="trigger"]').element)
  })
})
