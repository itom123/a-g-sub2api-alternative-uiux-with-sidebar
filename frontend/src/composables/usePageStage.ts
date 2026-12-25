import { readonly, ref } from 'vue'

/**
 * A page change without a flash (owner, 25 December 2026: "when users click ANY page, it should not black out or flick").
 * The new page is built out of sight while the page before it stays on the screen as a still picture; both change places
 * in one frame, when the new one has its content. A page that needs longer than a second shows its own loading state.
 */
export const HOLD_LIMIT = 1000
/** A line at the top says that something is coming, as for a page whose code still loads (NavigationProgress.vue). */
const SAY_AFTER = 100
const NOT_READY = '.ag-page-loading, .ag-waiting, .data-card-waiting, [aria-busy="true"]:not(button)'

const waiting = ref(false)
/** True while a page change takes long enough to say so. */
export const pageWaiting = readonly(waiting)

let shown: Promise<void> = Promise.resolve()
/** Resolves when the new page is on the screen; the router scrolls then, not under the page that is still there. */
export const pageShown = (): Promise<void> => shown

/** Vue empties the charts of a page it takes away. Their last picture stays. */
function keepCharts(page: HTMLElement) {
  for (const canvas of page.querySelectorAll('canvas')) {
    if (!canvas.width || !canvas.height) continue
    const still = canvas.cloneNode() as HTMLCanvasElement
    still.getContext('2d')?.drawImage(canvas, 0, 0)
    canvas.replaceWith(still)
  }
}

const hasContent = (page: HTMLElement) => [...page.children].some(part => !part.classList.contains('ag-hub-tabs') && part.getBoundingClientRect().height > 0)

/** The hooks of the <Transition> around the page (AppShell.vue). `mayHold`: false for a page that must leave at once. */
export function usePageStage(mayHold: () => boolean) {
  let held: { page: HTMLElement; remove: () => void } | null = null
  let coming: HTMLElement | null = null
  let finish: (() => void) | null = null
  let frame = 0
  let limit: ReturnType<typeof setTimeout> | undefined
  let say: ReturnType<typeof setTimeout> | undefined

  function show() {
    cancelAnimationFrame(frame)
    clearTimeout(limit)
    clearTimeout(say)
    waiting.value = false
    coming?.removeAttribute('data-coming')
    coming = null
    const before = held
    held = null
    before?.remove()
    finish?.()
    finish = null
  }

  function onLeave(element: Element, remove: () => void) {
    const page = element as HTMLElement
    // A page that was never seen, or that may not stay, goes at once. The one on the screen stays for the next.
    if (page === coming || !mayHold()) {
      if (page === coming) coming = null
      else show()
      remove()
      return
    }
    if (held) show()
    keepCharts(page)
    page.inert = true
    page.setAttribute('aria-hidden', 'true')
    page.removeAttribute('id')
    held = { page, remove }
  }

  function onBeforeEnter(element: Element) {
    if (!held) return
    coming = element as HTMLElement
    coming.setAttribute('data-coming', '')
    if (!finish) shown = new Promise(resolve => { finish = resolve })
  }

  function onEnter(element: Element, done: () => void) {
    done()
    if (element !== coming) return
    cancelAnimationFrame(frame)
    clearTimeout(limit)
    clearTimeout(say)
    const page = coming
    let calm = 0
    const look = () => {
      // Two frames in a row: a page starts to load in the frame after its first.
      calm = !page.querySelector(NOT_READY) && hasContent(page) ? calm + 1 : 0
      if (calm >= 2) show()
      else frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    limit = setTimeout(show, HOLD_LIMIT)
    say = setTimeout(() => { waiting.value = true }, SAY_AFTER)
  }

  return { onLeave, onBeforeEnter, onEnter, show }
}
