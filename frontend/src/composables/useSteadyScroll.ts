import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/** How long after a press its consequences are followed: an answer from the server comes as a new state of its own. */
const FOLLOW = 400

/**
 * A press never moves the control under the pointer (owner, 25 December 2026).
 * - Shorter content low on a page: the document would end higher than the window does, and the browser would pull the page
 *   down. From a press on, the page is at least as tall as what is on the screen; the room goes once it is out of sight.
 * - Something above the control opens or closes: the page is scrolled by as much, before it is painted.
 */
export function useSteadyScroll(page: Ref<HTMLElement | null>) {
  let kept: HTMLElement | null = null
  let pressed: { control: Element; top: number; scroll: number; until: number } | null = null
  let observer: ResizeObserver | null = null

  /** The height the page needs so that the window's lower edge still lies on it. */
  const needed = (element: HTMLElement) => Math.floor(window.innerHeight - element.getBoundingClientRect().top)

  function onPress(event: Event) {
    const element = page.value
    const control = event.target instanceof Element ? event.target.closest('button, summary, label, input, a, [role="tab"]') : null
    pressed = null
    observer?.disconnect()
    if (!element || !control || !element.contains(control)) return
    pressed = { control, top: control.getBoundingClientRect().top, scroll: window.scrollY, until: performance.now() + FOLLOW }
    for (const part of element.children) observer?.observe(part)
    if (window.scrollY <= 0) return
    const height = needed(element)
    if (height <= 0) return
    kept = element
    element.style.minHeight = `${height}px`
  }

  // Runs between layout and paint.
  function follow() {
    if (!pressed) return
    if (performance.now() > pressed.until || !pressed.control.isConnected) {
      pressed = null
      observer?.disconnect()
      return
    }
    // A page that scrolled on purpose (to details that opened) is left alone.
    if (window.scrollY !== pressed.scroll) { pressed = null; return }
    const moved = pressed.control.getBoundingClientRect().top - pressed.top
    if (Math.abs(moved) < 1) return
    window.scrollBy({ top: moved, behavior: 'instant' })
    pressed.scroll = window.scrollY
  }

  function onScroll() {
    if (!kept) return
    const height = needed(kept)
    if (!kept.isConnected || window.scrollY <= 0) {
      kept.style.minHeight = ''
      kept = null
    } else if (height < parseFloat(kept.style.minHeight)) kept.style.minHeight = `${height}px`
  }

  onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(follow)
    document.addEventListener('click', onPress, true)
    window.addEventListener('scroll', onScroll, { passive: true })
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    document.removeEventListener('click', onPress, true)
    window.removeEventListener('scroll', onScroll)
  })
}
