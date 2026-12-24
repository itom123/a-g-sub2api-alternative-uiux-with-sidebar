import { computed, nextTick, onBeforeUnmount, shallowRef, useId, watch } from 'vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'
import type { AdminUsageLog } from '@/types'

type DetailKind = 'cost' | 'tokens'
interface Detail {
  kind: DetailKind
  row: AdminUsageLog
  anchor: HTMLElement
  pinned: boolean
}

/** The figures themselves open the panel, so a pointer on its way across the list must rest on one first. */
const HOVER_REST_MS = 240

// One panel serves every row. Closed tables keep no document listeners.
export function useUsageBreakdown() {
  const detail = shallowRef<Detail>()
  const panel = shallowRef<HTMLElement>()
  const id = useId()
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  let restTimer: ReturnType<typeof setTimeout> | undefined
  const open = computed(() => !!detail.value)
  const { update, anchorVisible } = useFloatingPanel({
    open,
    panel,
    anchor: () => detail.value?.anchor,
    width: 376,
    preferSide: true,
    inset: 8,
    gap: 8
  })

  function stay() {
    clearTimeout(leaveTimer)
    clearTimeout(restTimer)
  }

  function close() {
    stay()
    detail.value = undefined
  }

  function preview(event: Event, kind: DetailKind, row: AdminUsageLog) {
    const anchor = event.currentTarget as HTMLElement
    const hover = event.type === 'mouseenter'
    if (detail.value?.pinned && hover) return
    stay()
    if (detail.value?.anchor === anchor) return
    const show = () => {
      detail.value = { kind, row, anchor, pinned: false }
      void nextTick(update)
    }
    // With a panel already on screen, the next figure takes it over at once.
    if (hover && !detail.value) restTimer = setTimeout(show, HOVER_REST_MS)
    else show()
  }

  function activate(event: Event, kind: DetailKind, row: AdminUsageLog) {
    const anchor = event.currentTarget as HTMLElement
    if (detail.value?.anchor === anchor && detail.value.pinned) {
      close()
      return
    }
    stay()
    detail.value = { kind, row, anchor, pinned: true }
    void nextTick(() => {
      update()
      panel.value?.scrollTo?.(0, 0)
    })
  }

  function leave(event: MouseEvent) {
    clearTimeout(restTimer)
    const current = detail.value
    if (!current || current.pinned || document.activeElement === current.anchor) return
    if (event.currentTarget !== panel.value && event.currentTarget !== current.anchor) return
    stay()
    leaveTimer = setTimeout(close, 140)
  }

  function outside(event: Event) {
    const target = event.target
    if (!(target instanceof Node) || panel.value?.contains(target) || detail.value?.anchor.contains(target)) return
    close()
  }

  function keyboard(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.target !== detail.value?.anchor || !panel.value) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      panel.value.scrollTop += event.key === 'ArrowDown' ? 40 : -40
    }
  }

  watch(open, (active, _, cleanup) => {
    if (!active) return
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', keyboard, true)
    cleanup(() => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', keyboard, true)
    })
  })
  watch(anchorVisible, visible => {
    // WebKit moves focus first and scrolls the new column into view afterwards.
    // The positioner hides the panel during that scroll and restores it on arrival.
    if (!visible && detail.value?.anchor !== document.activeElement) close()
  })
  onBeforeUnmount(stay)

  function active(kind: DetailKind, row: AdminUsageLog) {
    return detail.value?.kind === kind && detail.value.row === row
  }
  return { detail, panel, id, preview, activate, leave, stay, close, active }
}
