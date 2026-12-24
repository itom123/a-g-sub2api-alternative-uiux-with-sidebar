import type { Page } from '@playwright/test'

export interface DoubledRule { kind: string; outer: string; inner: string }

/**
 * Touching frames share one line (DESIGN.md "Layout"; owner, 5 December 2026: "whenever the edges of boxes converge,
 * the thickness doubles"). Finds every place where two drawn edges sit within a few pixels of each other, so the
 * line reads twice as thick: two framed boxes side by side or stacked, or a framed box flush inside a framed parent.
 * Lines drawn by a spread box-shadow or a resting outline count as frames; focus rings do not.
 */
export async function doubledRules(page: Page): Promise<DoubledRule[]> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && style.display !== 'contents'
        // false inside a closed <details>, which keeps its content laid out with content-visibility: hidden, and for a
        // hint at rest, which waits at opacity 0
        && ((el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility?.({ checkVisibilityCSS: true, opacityProperty: true }) ?? true)
    }
    type Side = 'Top' | 'Right' | 'Bottom' | 'Left'
    const drawn = (style: CSSStyleDeclaration, side: Side) => parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) >= 0.5
      && !['none', 'hidden'].includes(style.getPropertyValue(`border-${side.toLowerCase()}-style`))
      && !/rgba\([^)]*,\s*0\)$|transparent/.test(style.getPropertyValue(`border-${side.toLowerCase()}-color`))
    const name = (el: Element) => {
      const id = el.getAttribute('data-testid')
      const classes = [...el.classList].filter(c => !c.includes(':')).slice(0, 3).join('.')
      return `${el.tagName.toLowerCase()}${id ? `[${id}]` : ''}${classes ? `.${classes}` : ''}`
    }
    // An edge that a scrolling or clipping ancestor cuts off is not drawn, so it cannot double anything.
    const clipOf = (el: Element) => {
      const clip = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }
      for (let node = el.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
        const rect = node.getBoundingClientRect()
        if (style.overflowX !== 'visible') { clip.left = Math.max(clip.left, rect.left + parseFloat(style.borderLeftWidth)); clip.right = Math.min(clip.right, rect.right - parseFloat(style.borderRightWidth)) }
        if (style.overflowY !== 'visible') { clip.top = Math.max(clip.top, rect.top + parseFloat(style.borderTopWidth)); clip.bottom = Math.min(clip.bottom, rect.bottom - parseFloat(style.borderBottomWidth)) }
      }
      return clip
    }
    // Lines only double within one layer. A pinned table pane slides over the scrolled cells, just as a dropdown
    // floats over the page: its edge must not be joined to a badge that happens to pass a few pixels away.
    const layerOf = (el: Element) => {
      for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
        const position = getComputedStyle(node).position
        if (position === 'fixed' || position === 'sticky' || (position === 'absolute' && node.matches('[role="dialog"], [role="listbox"], [role="tooltip"], [class*="dropdown"], [class*="popover"], [class*="portal"], [class*="tooltip"]'))) return node
      }
      return document.body
    }
    const collapsedTable = (el: Element) => { const table = el.closest('table'); return table && getComputedStyle(table).borderCollapse === 'collapse' ? table : null }
    const boxes: { el: Element; rect: DOMRect; style: CSSStyleDeclaration; sides: Record<Side, boolean>; layer: Element }[] = []
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el)) continue
      const style = getComputedStyle(el)
      // Tailwind's outline-none is a transparent 2px outline: not a line.
      const outlined = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1 && !/rgba\([^)]*,\s*0\)$|transparent/.test(style.outlineColor) && !el.matches(':focus, :focus-visible'))
      const ring = (/\b0px 0px 0px [1-3]px/.test(style.boxShadow) && !style.boxShadow.includes('inset')) || outlined
      // An outline stands where its offset puts it: the line of a choice is drawn inside its room, 4px from the wall.
      const own = el.getBoundingClientRect()
      const bordered = (['Top', 'Right', 'Bottom', 'Left'] as Side[]).some(side => drawn(style, side))
      const grow = outlined && !bordered ? parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth) : 0
      const rect = new DOMRect(own.left - grow, own.top - grow, own.width + 2 * grow, own.height + 2 * grow)
      const clip = clipOf(el)
      // An edge is drawn only where it lies inside the clip box: an element scrolled wholly past a scrolling ancestor
      // (a checkbox at the end of a scrolled list) has no visible edge to double, whichever side it lies on.
      const across = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) > Math.max(a0, b0)
      const between = (v: number, lo: number, hi: number) => v >= lo - 0.5 && v <= hi + 0.5
      const inX = across(rect.left, rect.right, clip.left, clip.right)
      const inY = across(rect.top, rect.bottom, clip.top, clip.bottom)
      const sides = {
        Top: (drawn(style, 'Top') || ring) && between(rect.top, clip.top, clip.bottom) && inX,
        Right: (drawn(style, 'Right') || ring) && between(rect.right, clip.left, clip.right) && inY,
        Bottom: (drawn(style, 'Bottom') || ring) && between(rect.bottom, clip.top, clip.bottom) && inX,
        Left: (drawn(style, 'Left') || ring) && between(rect.left, clip.left, clip.right) && inY,
      }
      if (sides.Top || sides.Right || sides.Bottom || sides.Left) boxes.push({ el, rect, style, sides, layer: layerOf(el) })
    }
    // Edges 0–3px apart read as one thick line; a 1px overlap (shared pixel) is the intended join.
    const near = (a: number, b: number) => b - a >= -0.6 && b - a <= 3.4
    const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)
    const found = new Map<string, { kind: string; outer: string; inner: string }>()
    const add = (kind: string, a: Element, b: Element) => { const item = { kind, outer: name(a), inner: name(b) }; found.set(`${item.kind}|${item.outer}|${item.inner}`, item) }
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b || a.layer !== b.layer || a.el.contains(b.el) || b.el.contains(a.el)) continue
        const table = collapsedTable(a.el)
        if (table && table === collapsedTable(b.el)) continue
        if (a.sides.Right && b.sides.Left && near(a.rect.right, b.rect.left) && overlap(a.rect.top, a.rect.bottom, b.rect.top, b.rect.bottom) > 2) add('side by side', a.el, b.el)
        if (a.sides.Bottom && b.sides.Top && near(a.rect.bottom, b.rect.top) && overlap(a.rect.left, a.rect.right, b.rect.left, b.rect.right) > 2) add('stacked', a.el, b.el)
      }
    }
    const byElement = new Map(boxes.map(box => [box.el, box]))
    for (const child of boxes) {
      let parent = child.el.parentElement
      while (parent && parent !== document.body && !byElement.has(parent)) parent = parent.parentElement
      const frame = parent ? byElement.get(parent) : undefined
      if (!frame) continue
      const inset: Record<Side, number> = {
        Left: child.rect.left - (frame.rect.left + parseFloat(frame.style.borderLeftWidth)),
        Right: (frame.rect.right - parseFloat(frame.style.borderRightWidth)) - child.rect.right,
        Top: child.rect.top - (frame.rect.top + parseFloat(frame.style.borderTopWidth)),
        Bottom: (frame.rect.bottom - parseFloat(frame.style.borderBottomWidth)) - child.rect.bottom,
      }
      for (const side of ['Left', 'Right', 'Top', 'Bottom'] as Side[]) {
        if (child.sides[side] && frame.sides[side] && inset[side] >= -0.6 && inset[side] <= 3.4) add(`flush ${side.toLowerCase()}`, frame.el, child.el)
      }
    }
    return [...found.values()]
  })
}
