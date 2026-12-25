import { nextTick, onBeforeUnmount, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { placeFloatingPanel, readViewportBounds, type FloatingPlacement } from '@/utils/floatingPanel'

/** Distance kept from every edge of the visible screen (the golden ladder's 12). */
export const FLOATING_INSET = 12
/** Space between a trigger and its panel. */
export const FLOATING_GAP = 0

export type FloatingWidth = number | 'anchor' | 'content'

export interface UseFloatingPanelOptions {
  open: MaybeRefOrGetter<boolean>
  /** The trigger, or the wrapper around it, that the panel opens from. */
  anchor: MaybeRefOrGetter<HTMLElement | null | undefined>
  /** The panel itself: teleported to body, so no ancestor can clip it. */
  panel: Ref<HTMLElement | null | undefined>
  /** The part of the panel that scrolls. A header (a search row) and a footer outside it stay in view and count
   *  towards the height budget. Defaults to the panel. */
  body?: Ref<HTMLElement | null | undefined>
  /** Pixels; 'anchor' for at least the trigger's width; 'content' for the panel's own width. Always clamped to the screen. */
  width?: MaybeRefOrGetter<FloatingWidth>
  minWidth?: MaybeRefOrGetter<number | undefined>
  align?: MaybeRefOrGetter<'start' | 'end' | 'center'>
  preferSide?: boolean
  maxHeight?: MaybeRefOrGetter<number | undefined>
  gap?: number
  inset?: number
  /** False hands the panel back to its stylesheet (the date picker's bottom sheet on phones). */
  enabled?: MaybeRefOrGetter<boolean>
}

const POSITION_PROPERTIES = ['position', 'left', 'top', 'right', 'bottom', 'width', 'min-width', 'max-width', 'max-height', 'visibility']

/**
 * A panel shares the wall of what it hangs from (ag-overlays.css §2). A room of a frame has its walls around it, one pixel
 * outside; a field carries its own border; an icon alone keeps a small distance.
 */
function readAnchor(anchor: HTMLElement): { rect: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width'>, gap: number, room: boolean } {
  const box = anchor.getBoundingClientRect()
  const trigger = anchor.matches('button') ? anchor : anchor.querySelector<HTMLElement>('button') ?? anchor
  if (parseFloat(getComputedStyle(trigger).borderTopWidth) > 0) return { rect: box, gap: -1, room: false }
  if (anchor.closest('.ag-tool-room, .ag-title-side, .ag-fill, .data-card-actions')) {
    return { rect: { left: box.left - 1, right: box.right + 1, top: box.top, bottom: box.bottom, width: box.width + 2 }, gap: 0, room: true }
  }
  return { rect: box, gap: FLOATING_GAP, room: false }
}

/**
 * Keeps a floating panel inside the visible screen while it is open: placed on open, and placed again when the page or
 * any scroll container scrolls, the window resizes or turns, the visual viewport changes (pinch zoom, an on-screen
 * keyboard), or the trigger or the panel's content changes size. The panel's position is written straight to its
 * style, so the caller keeps its own classes and :style for everything else.
 */
export function useFloatingPanel(options: UseFloatingPanelOptions) {
  const side = ref<FloatingPlacement['side']>('bottom')
  const anchorVisible = ref(true)
  let frame = 0
  let frameIsTimeout = false
  let listening = false
  let resizeObserver: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null

  const enabled = () => options.enabled === undefined || toValue(options.enabled)

  const release = (panel: HTMLElement) => {
    for (const property of POSITION_PROPERTIES) panel.style.removeProperty(property)
    delete panel.dataset.side
    panel.removeAttribute('data-room')
  }

  const update = () => {
    frame = 0
    const panel = options.panel.value
    const anchor = toValue(options.anchor)
    if (!panel || !anchor || !toValue(options.open)) return
    if (!enabled()) {
      release(panel)
      return
    }

    const { visible, bounds } = readViewportBounds(options.inset ?? FLOATING_INSET)
    const { rect, gap, room } = readAnchor(anchor)
    // In a room words stand on the axis, in a field at its left edge; the list keeps to what it hangs from.
    panel.toggleAttribute('data-room', room)
    const usableWidth = Math.max(0, bounds.right - bounds.left)
    const width = toValue(options.width) ?? 'content'
    const minWidth = Math.min(toValue(options.minWidth) ?? 0, usableWidth)
    const style = panel.style
    style.position = 'fixed'
    style.right = 'auto'
    style.bottom = 'auto'
    // A field nearly as wide as the screen sets the limit: long names wrap, the panel keeps the field's walls.
    style.maxWidth = `${width === 'anchor' && rect.width > usableWidth * 0.75 ? rect.width : usableWidth}px`
    if (typeof width === 'number') {
      style.width = `${Math.min(Math.max(width, minWidth), usableWidth)}px`
      style.minWidth = '0px'
    } else {
      style.removeProperty('width')
      style.minWidth = `${Math.min(Math.max(width === 'anchor' ? rect.width : 0, minWidth), usableWidth)}px`
    }

    // Measure with the width settled (wrapping changes the height). The natural height is everything outside the
    // scrolling body plus the body's full content, within any ceiling the body's own stylesheet sets.
    const body = options.body?.value ?? panel
    const bodyCeiling = parseFloat(getComputedStyle(body).maxHeight)
    const bodyNatural = Math.min(body.scrollHeight, Number.isFinite(bodyCeiling) ? bodyCeiling : Number.POSITIVE_INFINITY)
    const naturalHeight = panel.offsetHeight - (body === panel ? panel.clientHeight : body.clientHeight) + bodyNatural

    const box = options.preferSide ? panel.getBoundingClientRect() : null
    // A panel wider than its room keeps inside the frame the room belongs to, flush with the frame's wall.
    const frameRect = anchor.closest('.ag-set, .modal-content')?.getBoundingClientRect()
    const drawn = box?.width ?? panel.offsetWidth
    if (frameRect && frameRect.width >= drawn) {
      bounds.left = Math.max(bounds.left, frameRect.left)
      bounds.right = Math.min(bounds.right, frameRect.right)
    }
    const placement = placeFloatingPanel({
      anchor: rect,
      width: drawn,
      naturalHeight: Math.max(naturalHeight, box?.height ?? 0),
      preferSide: options.preferSide,
      bounds,
      align: toValue(options.align) ?? 'end',
      gap: options.gap ?? gap,
      maxHeight: toValue(options.maxHeight)
    })
    // A page that keeps a scrollbar gutter on both sides (the sign-in pages) starts its fixed boxes behind the left one.
    const root = document.documentElement
    const gutter = getComputedStyle(root).getPropertyValue('scrollbar-gutter').includes('both-edges') ? root.getBoundingClientRect().left : 0
    // Not rounded: a trigger often starts on half a pixel (a centred page). The browser snaps both the same way, so their
    // walls meet; a rounded panel stood one pixel beside its trigger.
    style.left = `${placement.left - gutter}px`
    style.top = `${placement.top}px`
    style.maxHeight = `${Math.floor(placement.maxHeight)}px`

    // A trigger scrolled out of sight takes its panel with it until it returns.
    const shown = rect.bottom > visible.top && rect.top < visible.bottom && rect.right > visible.left && rect.left < visible.right
    style.visibility = shown ? '' : 'hidden'
    anchorVisible.value = shown
    side.value = placement.side
    panel.dataset.side = placement.side
  }

  const schedule = () => {
    if (frame) return
    if (typeof requestAnimationFrame === 'function') {
      frameIsTimeout = false
      frame = requestAnimationFrame(update)
    } else {
      frameIsTimeout = true
      frame = setTimeout(update, 16) as unknown as number
    }
  }

  const cancel = () => {
    if (!frame) return
    if (frameIsTimeout) clearTimeout(frame)
    else cancelAnimationFrame(frame)
    frame = 0
  }

  const observe = () => {
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    const anchor = toValue(options.anchor)
    const panel = options.panel.value
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver ??= new ResizeObserver(schedule)
      if (anchor) resizeObserver.observe(anchor)
      if (panel) resizeObserver.observe(panel)
    }
    if (panel && typeof MutationObserver !== 'undefined') {
      mutationObserver ??= new MutationObserver(schedule)
      mutationObserver.observe(panel, { childList: true, subtree: true, characterData: true })
    }
  }

  const listen = () => {
    if (listening || typeof window === 'undefined') return
    listening = true
    window.addEventListener('resize', schedule)
    window.addEventListener('orientationchange', schedule)
    document.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.visualViewport?.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('scroll', schedule)
  }

  const stop = () => {
    cancel()
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    if (!listening) return
    listening = false
    window.removeEventListener('resize', schedule)
    window.removeEventListener('orientationchange', schedule)
    document.removeEventListener('scroll', schedule, { capture: true })
    window.visualViewport?.removeEventListener('resize', schedule)
    window.visualViewport?.removeEventListener('scroll', schedule)
  }

  watch(
    () => toValue(options.open),
    (open) => {
      if (!open) {
        stop()
        return
      }
      listen()
      void nextTick(() => {
        observe()
        update()
      })
    },
    { immediate: true }
  )

  // The panel mounts after `open` turns true (v-if inside a Teleport); place it before the browser paints.
  watch(
    () => options.panel.value,
    (panel) => {
      if (!panel || !toValue(options.open)) return
      observe()
      update()
    },
    { flush: 'post' }
  )

  watch(() => toValue(options.enabled), () => {
    if (toValue(options.open)) update()
  })

  onBeforeUnmount(stop)

  return { side, anchorVisible, update, schedule }
}
