export interface FloatingPanelPosition {
  top: number | null
  bottom: number | null
  left: number
  width: number
  maxHeight: number
}

export interface FloatingPanelOptions {
  viewportPadding?: number
  gap?: number
  maxWidth?: number
  maxHeightRatio?: number
  mobileBreakpoint?: number
  minComfortableHeight?: number
}

/**
 * 计算挂载到 body 的浮层位置，避免触发按钮靠近视口边缘时浮层被挤到屏幕外。
 */
export const getFloatingPanelPosition = (
  triggerRect: Pick<DOMRect, 'top' | 'right' | 'bottom'>,
  viewportWidth: number,
  viewportHeight: number,
  options: FloatingPanelOptions = {}
): FloatingPanelPosition => {
  const viewportPadding = options.viewportPadding ?? 16
  const gap = options.gap ?? 8
  const maxWidth = options.maxWidth ?? 320
  const maxHeightRatio = options.maxHeightRatio ?? 0.7
  const mobileBreakpoint = options.mobileBreakpoint ?? 768
  const minComfortableHeight = options.minComfortableHeight ?? 240

  const availableWidth = Math.max(0, viewportWidth - viewportPadding * 2)
  const width = Math.min(maxWidth, availableWidth)
  const left = viewportWidth < mobileBreakpoint
    ? viewportPadding
    : Math.max(
        viewportPadding,
        Math.min(triggerRect.right - width, viewportWidth - width - viewportPadding)
      )

  const preferredMaxHeight = Math.max(0, Math.floor(viewportHeight * maxHeightRatio))
  const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - gap - viewportPadding)
  const spaceAbove = Math.max(0, triggerRect.top - gap - viewportPadding)
  const openAbove = spaceBelow < Math.min(minComfortableHeight, preferredMaxHeight) && spaceAbove > spaceBelow
  const maxHeight = Math.min(preferredMaxHeight, openAbove ? spaceAbove : spaceBelow)

  return {
    top: openAbove ? null : triggerRect.bottom + gap,
    bottom: openAbove ? viewportHeight - triggerRect.top + gap : null,
    left,
    width,
    maxHeight
  }
}

/** A rectangle in layout-viewport coordinates (the space getBoundingClientRect and position: fixed use). */
export interface FloatingBox {
  left: number
  top: number
  right: number
  bottom: number
}

export interface FloatingPlacementInput {
  anchor: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>
  /** The panel's width as drawn (callers clamp it to the bounds first). */
  width: number
  /** The height the panel would take with no limit: header, the whole list, footer. */
  naturalHeight: number
  /** The usable part of the screen: the visible viewport less the edge inset and safe areas. */
  bounds: FloatingBox
  /** 'end' lines the panel's right edge up with the trigger's (the toolbar menus); 'start' its left edge; 'center' puts
   *  both on one axis. */
  align?: 'start' | 'end' | 'center'
  /** Place details beside the reading when enough space is available. */
  preferSide?: boolean
  gap?: number
  /** A ceiling for tall lists even when the screen has more room. */
  maxHeight?: number
  /** The smallest band worth opening into; with less room on both sides the panel covers its trigger. */
  minHeight?: number
}

export interface FloatingPlacement {
  left: number
  top: number
  width: number
  maxHeight: number
  /** Which side of the trigger the panel opened on; 'over' when neither side had room and it covers the trigger. */
  side: 'top' | 'bottom' | 'over' | 'left' | 'right'
}

/**
 * Places a menu or picker (teleported to body, position: fixed) inside the usable screen.
 * Across: the panel never starts left of or ends right of the bounds, whatever the trigger's position.
 * Down: it opens on the side that fits the whole panel (below first), else on the roomier side, and its height is
 * capped to that side's room so the list scrolls inside it instead of running off the screen.
 */
export const placeFloatingPanel = (input: FloatingPlacementInput): FloatingPlacement => {
  const { anchor, bounds } = input
  const gap = input.gap ?? 4
  const cap = Math.max(0, input.maxHeight ?? Number.POSITIVE_INFINITY)
  const width = Math.max(0, Math.min(input.width, bounds.right - bounds.left))
  const preferredLeft = input.align === 'start' ? anchor.left : input.align === 'center' ? (anchor.left + anchor.right - width) / 2 : anchor.right - width
  const left = Math.max(bounds.left, Math.min(preferredLeft, bounds.right - width))

  const wanted = Math.min(input.naturalHeight, cap)
  if (input.preferSide) {
    const right = anchor.right + gap
    const left = anchor.left - gap - width
    const fits = (x: number) => x >= bounds.left && x + width <= bounds.right
    if (fits(right) || fits(left)) {
      const side = fits(right) ? 'right' : 'left'
      const maxHeight = Math.max(0, Math.min(cap, bounds.bottom - bounds.top))
      const height = Math.min(wanted, maxHeight)
      const centered = (anchor.top + anchor.bottom - height) / 2
      const top = Math.max(bounds.top, Math.min(centered, bounds.bottom - height))
      return { left: side === 'right' ? right : left, top, width, maxHeight, side }
    }
  }
  const below = bounds.bottom - (anchor.bottom + gap)
  const above = anchor.top - gap - bounds.top
  let side: 'top' | 'bottom'
  if (wanted <= below) side = 'bottom'
  else if (wanted <= above) side = 'top'
  else side = above > below ? 'top' : 'bottom'
  const room = side === 'top' ? above : below
  const minHeight = Math.min(wanted, input.minHeight ?? 120)

  if (room >= minHeight) {
    const maxHeight = Math.max(0, Math.min(cap, room, bounds.bottom - bounds.top))
    const height = Math.min(input.naturalHeight, maxHeight)
    const preferredTop = side === 'top' ? anchor.top - gap - height : anchor.bottom + gap
    // A trigger partly past an edge must not take its panel with it.
    const top = Math.max(bounds.top, Math.min(preferredTop, bounds.bottom - height))
    return { left, width, maxHeight, side, top }
  }

  // Neither side has a usable band (a very short screen, or the trigger has scrolled to an edge):
  // keep the whole panel on screen and let it cover the trigger.
  const maxHeight = Math.max(0, Math.min(cap, bounds.bottom - bounds.top))
  const height = Math.min(input.naturalHeight, maxHeight)
  const top = Math.max(bounds.top, Math.min(anchor.bottom + gap, bounds.bottom - height))
  return { left, top, width, maxHeight, side: 'over' }
}

/** Safe-area insets (notches, home indicator) in px; all zero where the browser has none. */
export const readSafeAreaInsets = (): FloatingBox => {
  const none = { left: 0, top: 0, right: 0, bottom: 0 }
  if (typeof document === 'undefined' || !document.body || typeof getComputedStyle !== 'function') return none
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
    + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const read = (value: string) => {
    const parsed = parseFloat(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  const insets = { left: read(style.paddingLeft), top: read(style.paddingTop), right: read(style.paddingRight), bottom: read(style.paddingBottom) }
  probe.remove()
  return insets
}

/**
 * The visible part of the screen in layout-viewport coordinates, and the usable bounds inside it: the visual viewport
 * (pinch zoom, an on-screen keyboard) less `inset` on every side, or the safe area where that is larger.
 */
export const readViewportBounds = (inset: number): { visible: FloatingBox; bounds: FloatingBox } => {
  const viewport = typeof window !== 'undefined' ? window.visualViewport : null
  const clientWidth = typeof document !== 'undefined' ? document.documentElement?.clientWidth || 0 : 0
  const width = viewport?.width || clientWidth || window.innerWidth
  const height = viewport?.height || window.innerHeight
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const safe = readSafeAreaInsets()
  return {
    visible: { left, top, right: left + width, bottom: top + height },
    bounds: {
      left: left + Math.max(inset, safe.left),
      top: top + Math.max(inset, safe.top),
      right: left + width - Math.max(inset, safe.right),
      bottom: top + height - Math.max(inset, safe.bottom)
    }
  }
}

/**
 * 计算提示浮层（挂载到 body、position: fixed）的左上角坐标，保证浮层留在视口内。
 * 主轴先放首选侧（上方、下方或右侧），放不下就翻到对侧，两侧都放不下（手机窄屏）就贴视口边缘；
 * 交叉轴先与触发元素居中对齐，再夹在视口内。
 */
export const getTooltipPosition = (
  anchor: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>,
  box: { width: number; height: number },
  viewportWidth: number,
  viewportHeight: number,
  side: 'top' | 'bottom' | 'right' = 'top',
  gap = 8,
  viewportPadding = gap
): { left: number; top: number } => {
  const clamp = (start: number, size: number, viewport: number) =>
    Math.max(viewportPadding, Math.min(start, viewport - viewportPadding - size))
  const fits = (start: number, size: number, viewport: number) =>
    start >= viewportPadding && start + size <= viewport - viewportPadding
  const flip = (preferred: number, fallback: number, size: number, viewport: number) => {
    if (fits(preferred, size, viewport)) return preferred
    if (fits(fallback, size, viewport)) return fallback
    return clamp(preferred, size, viewport)
  }

  if (side === 'right') {
    return {
      left: flip(anchor.right + gap, anchor.left - gap - box.width, box.width, viewportWidth),
      top: clamp((anchor.top + anchor.bottom - box.height) / 2, box.height, viewportHeight)
    }
  }
  const above = anchor.top - gap - box.height
  const below = anchor.bottom + gap
  return {
    left: clamp((anchor.left + anchor.right - box.width) / 2, box.width, viewportWidth),
    top: side === 'bottom'
      ? flip(below, above, box.height, viewportHeight)
      : flip(above, below, box.height, viewportHeight)
  }
}
