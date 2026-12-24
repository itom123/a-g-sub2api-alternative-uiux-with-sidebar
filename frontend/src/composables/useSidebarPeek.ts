import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/**
 * The closed sidebar shows itself while the mouse rests at the window's left edge (owner, 24 December 2026). It lies
 * over the page, so nothing moves: a press on the AG mark keeps it, and it leaves with the mouse. A finger and the
 * keyboard use the mark.
 */
// The page's own margin. Nothing to press stands in it, except a part of the mark.
export const PEEK_EDGE = 32
// A mouse that only passes opens nothing. The panels of the header close after the same time.
export const PEEK_REST = 160

// Kept from page to page: after a press on the mark or on a row, the mouse first leaves the edge. Without this, the
// sidebar would come back under the mouse that has just closed it.
let armed = true

export function useSidebarPeek(closed: Ref<boolean>, sidebar: Ref<HTMLElement | null>, mark: Ref<HTMLElement | null>) {
  const peeking = ref(false)
  let wanted = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function want(next: boolean) {
    if (wanted === next) return
    wanted = next
    clearTimeout(timer)
    if (peeking.value !== next) timer = setTimeout(() => { peeking.value = next }, PEEK_REST)
  }

  function onMove(event: PointerEvent) {
    // A pressed button is a selection or a drag.
    if (!closed.value || event.pointerType !== 'mouse' || event.buttons) return
    const over = (element: HTMLElement | null) => event.target instanceof Node && !!element?.contains(event.target)
    const near = event.clientX < PEEK_EDGE || over(mark.value)
    if (!near) armed = true
    if (peeking.value) want(near || over(sidebar.value))
    else want(near && armed && !document.querySelector('[aria-modal="true"]'))
  }
  const onLeave = () => want(false)

  /** Ends the visit at once. Returns true if the sidebar was on the screen. */
  function end(): boolean {
    const shown = peeking.value
    clearTimeout(timer)
    armed = false
    wanted = false
    peeking.value = false
    return shown
  }

  onMounted(() => {
    document.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
  })
  onBeforeUnmount(() => {
    // A page opened from the visiting sidebar starts without it.
    if (peeking.value) end()
    clearTimeout(timer)
    document.removeEventListener('pointermove', onMove)
    document.documentElement.removeEventListener('pointerleave', onLeave)
  })
  return { peeking, end }
}
