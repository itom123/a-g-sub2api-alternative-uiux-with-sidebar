import { computed, ref, watch, type Ref } from 'vue'

interface HeaderPanel {
  close: () => void
  pinned: () => boolean
}

// A pointer can cross several neighboring controls on its way to a panel.
// A pinned panel keeps its place until the user activates another control.
let active: HeaderPanel | null = null

/** The header stays from page to page; what hangs from it does not. */
export const closeHeaderPanels = () => { active?.close() }

export function useHeaderPanel(container: Ref<HTMLElement | null>) {
  const pinned = ref(false)
  const hovered = ref(false)
  const style = ref<Record<string, string>>({})
  let leaveTimer: ReturnType<typeof setTimeout> | undefined

  const open = computed(() => pinned.value || hovered.value)
  const panel: HeaderPanel = { close, pinned: () => pinned.value }

  function place() {
    const el = container.value
    if (!el) return
    const header = el.closest('header')
    const anchor = el.getBoundingClientRect()
    const top = header ? header.getBoundingClientRect().bottom : anchor.bottom
    const width = document.documentElement.clientWidth
    const edge = Math.round(top * 100) / 100
    const maxHeight = `calc(100dvh - ${edge}px - 12px)`
    style.value = width < 640
      ? { top: `${edge}px`, left: '0px', right: '0px', maxHeight }
      : { top: `${edge}px`, right: `${Math.max(8, Math.round(width - anchor.right))}px`, maxHeight }
  }

  function cancelLeave() {
    clearTimeout(leaveTimer)
    leaveTimer = undefined
  }

  function enter(event?: PointerEvent) {
    if (event?.pointerType === 'touch' || (active !== panel && active?.pinned())) return
    cancelLeave()
    place()
    hovered.value = true
  }

  function leave() {
    cancelLeave()
    if (!hovered.value) return
    leaveTimer = setTimeout(() => { hovered.value = false }, 160)
  }

  function toggle() {
    if (pinned.value) return close()
    place()
    pinned.value = true
  }

  function close() {
    cancelLeave()
    pinned.value = false
    hovered.value = false
  }

  function onOutside(event: Event) {
    const target = event.target
    // A dialog opened from the account panel is teleported to the body.
    if (!(target instanceof Node) || (target instanceof Element && target.closest('[aria-modal="true"]'))) return
    if (!container.value?.contains(target)) close()
    else if (event.type === 'focusin' && target instanceof Element && target.closest('.ag-hang-panel')) pinned.value = true
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || document.querySelector('[aria-modal="true"]')) return
    const el = container.value
    const restore = el?.contains(document.activeElement)
    close()
    if (restore) el?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true })
    event.preventDefault()
  }

  function onResize() {
    if (!container.value?.getClientRects().length) close()
    else place()
  }

  watch(container, el => {
    if (!el && open.value) close()
  })

  watch(open, (shown, _, onCleanup) => {
    if (!shown) return
    active?.close()
    active = panel
    document.addEventListener('click', onOutside)
    document.addEventListener('focusin', onOutside)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    onCleanup(() => {
      if (active === panel) active = null
      cancelLeave()
      document.removeEventListener('click', onOutside)
      document.removeEventListener('focusin', onOutside)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    })
  }, { flush: 'sync' })

  return { open, pinned, style, enter, leave, toggle, close, place }
}
