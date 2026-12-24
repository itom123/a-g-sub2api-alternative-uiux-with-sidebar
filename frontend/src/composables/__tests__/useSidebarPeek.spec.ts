import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { PEEK_EDGE, PEEK_REST, useSidebarPeek } from '../useSidebarPeek'

type Move = { pointerType?: string; buttons?: number }
// jsdom has no PointerEvent.
function pointer(clientX: number, { pointerType = 'mouse', buttons = 0 }: Move = {}) {
  return Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX, buttons }), { pointerType })
}

function setup(isClosed = true) {
  const closed = ref(isClosed), sidebar = ref<HTMLElement | null>(null), mark = ref<HTMLElement | null>(null)
  let peek!: ReturnType<typeof useSidebarPeek>
  const wrapper = mount(defineComponent({
    setup() { peek = useSidebarPeek(closed, sidebar, mark); return () => h('div', [h('button', { ref: mark }), h('aside', { ref: sidebar }), h('main')]) },
  }), { attachTo: document.body })
  const move = (clientX: number, target = 'main', init: Move = {}) =>
    wrapper.get(target).element.dispatchEvent(pointer(clientX, init))
  const rest = () => vi.advanceTimersByTime(PEEK_REST)
  move(600) // the mouse starts away from the edge
  return { closed, wrapper, move, rest, peek }
}

describe('useSidebarPeek', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

  it('shows the closed sidebar when the mouse rests at the edge, and hides it when the mouse leaves', () => {
    const { move, rest, peek } = setup()
    move(PEEK_EDGE - 1)
    expect(peek.peeking.value).toBe(false)
    rest()
    expect(peek.peeking.value).toBe(true)
    move(200, 'aside'); rest()
    expect(peek.peeking.value).toBe(true)
    move(400); rest()
    expect(peek.peeking.value).toBe(false)
  })

  it('opens over the mark as well, and not for a mouse that only passes', () => {
    const { move, rest, peek } = setup()
    move(10); move(PEEK_EDGE); rest()
    expect(peek.peeking.value).toBe(false)
    move(50, 'button'); rest()
    expect(peek.peeking.value).toBe(true)
  })

  it.each([['a finger', { pointerType: 'touch' }], ['a drag', { buttons: 1 }]])('ignores %s', (_, init) => {
    const { move, rest, peek } = setup()
    move(5, 'main', init); rest()
    expect(peek.peeking.value).toBe(false)
  })

  it('stays away while the sidebar is open or a dialog is on the page', () => {
    const open = setup(false)
    open.move(5); open.rest()
    expect(open.peek.peeking.value).toBe(false)
    const { move, rest, peek } = setup()
    document.body.insertAdjacentHTML('beforeend', '<div aria-modal="true"></div>')
    move(5); rest()
    expect(peek.peeking.value).toBe(false)
  })

  it('does not come back under the mouse that closed it, on this page or on the next one', () => {
    const { move, rest, peek, wrapper } = setup()
    move(5); rest()
    expect(peek.end()).toBe(true)
    move(6); rest()
    expect(peek.peeking.value).toBe(false)
    move(300); move(5); rest()
    expect(peek.peeking.value).toBe(true)
    wrapper.unmount()
    const next = useNext()
    next.move(6); next.rest()
    expect(next.peek.peeking.value).toBe(false)
  })
})

/** The next page, with the mouse still where it was. */
function useNext() {
  const closed = ref(true), sidebar = ref<HTMLElement | null>(null), mark = ref<HTMLElement | null>(null)
  let peek!: ReturnType<typeof useSidebarPeek>
  const wrapper = mount(defineComponent({ setup() { peek = useSidebarPeek(closed, sidebar, mark); return () => h('main') } }), { attachTo: document.body })
  return {
    peek, rest: () => vi.advanceTimersByTime(PEEK_REST),
    move: (clientX: number) => wrapper.element.dispatchEvent(pointer(clientX)),
  }
}
