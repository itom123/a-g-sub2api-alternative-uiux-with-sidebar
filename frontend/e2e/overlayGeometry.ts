import { expect, type Locator, type Page } from '@playwright/test'

/** The distance useFloatingPanel keeps from every edge of the visible screen. */
export const FLOATING_INSET = 12

export interface OverlayBox {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  viewportWidth: number
  viewportHeight: number
}

/** An open overlay's drawn box, and the visible viewport it has to fit (the visual viewport where there is one). */
export async function overlayBox(overlay: Locator): Promise<OverlayBox> {
  return overlay.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const viewport = window.visualViewport
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
      viewportWidth: viewport?.width ?? innerWidth,
      viewportHeight: viewport?.height ?? innerHeight
    }
  })
}

/**
 * audit()'s scrollWidth check cannot see a menu that opens past the left edge (it does not widen the page) or one
 * hidden by an overflow-hidden shell. This measures the open menu, list or picker itself: every edge has to lie inside
 * the visible screen less `inset`.
 */
export async function expectOverlayInView(overlay: Locator, label: string, inset = FLOATING_INSET): Promise<OverlayBox> {
  const box = await overlayBox(overlay)
  const slack = 0.5
  expect.soft(box.left, `${label}: left edge inside the screen`).toBeGreaterThanOrEqual(inset - slack)
  expect.soft(box.right, `${label}: right edge inside the screen`).toBeLessThanOrEqual(box.viewportWidth - inset + slack)
  expect.soft(box.top, `${label}: top edge inside the screen`).toBeGreaterThanOrEqual(inset - slack)
  expect.soft(box.bottom, `${label}: bottom edge inside the screen`).toBeLessThanOrEqual(box.viewportHeight - inset + slack)
  return box
}

/**
 * Scrolls the first and the last item into view inside the overlay and hit-tests each near the start of its label, so
 * an item cut by an edge, left out of the scroll range or covered by a header or card fails.
 */
export async function expectItemsReachable(overlay: Locator, label: string, itemSelector = '[role^="menuitem"], [role="option"], button') {
  const result = await overlay.evaluate((element, selector) => {
    const items = Array.from(element.querySelectorAll<HTMLElement>(selector)).filter(item => item.getClientRects().length > 0)
    const reach = (item: HTMLElement | undefined) => {
      if (!item) return false
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const rect = item.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + Math.min(rect.width / 2, 24), rect.top + rect.height / 2)
      return Boolean(hit && (hit === item || item.contains(hit)))
    }
    return { count: items.length, first: reach(items[0]), last: reach(items[items.length - 1]) }
  }, itemSelector)
  expect.soft(result.count, `${label}: has items`).toBeGreaterThan(0)
  expect.soft(result.first, `${label}: first item can be reached`).toBe(true)
  expect.soft(result.last, `${label}: last item can be reached`).toBe(true)
}

/**
 * Presses the page somewhere inert (not a link, control, label or an open overlay), the way a person dismisses a menu,
 * without risking a press on a sidebar link that navigates away.
 */
export async function pressOutside(page: Page) {
  const point = await page.evaluate(() => {
    const interactive = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [tabindex], .ag-floating-menu, .select-dropdown-portal, .date-picker-dropdown, [role="dialog"]'
    const width = innerWidth
    const height = innerHeight
    for (let y = height - 6; y > 6; y -= 23) {
      for (let x = width - 6; x > 6; x -= 29) {
        const hit = document.elementFromPoint(x, y)
        if (hit && !hit.closest(interactive)) return { x, y }
      }
    }
    return null
  })
  if (!point) throw new Error('no inert point to press outside the overlay')
  await page.mouse.click(point.x, point.y)
}

/**
 * Scrolls a wide table sideways, as a person would, until a control in a scrolling column sits in the clear band
 * between the frozen first and last columns, and checks that band can hold it. A frozen column wide enough to cover
 * the whole band (a long address did at 1024px) leaves the scrolling columns unreachable and fails here.
 */
export async function bringIntoClearBand(control: Locator, label: string) {
  const band = await control.evaluate((element) => {
    let container: HTMLElement | null = element.parentElement
    while (container && !(container.scrollWidth > container.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(container).overflowX))) container = container.parentElement
    const table = element.closest('table')
    if (!container || !table) return null
    const edges = () => {
      const box = container!.getBoundingClientRect()
      const frozenLeft = Array.from(table.querySelectorAll('thead th:is(.sticky-col-left, .sticky-col-left-first, .sticky-col-left-second)')).map(cell => cell.getBoundingClientRect().right)
      const frozenRight = Array.from(table.querySelectorAll('thead th.sticky-col-right')).map(cell => cell.getBoundingClientRect().left)
      return { left: Math.max(box.left, ...frozenLeft), right: Math.min(box.right, ...frozenRight) }
    }
    const before = edges()
    const rect = element.getBoundingClientRect()
    container.scrollLeft += rect.left + rect.width / 2 - (before.left + before.right) / 2
    const after = edges()
    const placed = element.getBoundingClientRect()
    return { width: after.right - after.left, control: placed.width, inside: placed.left >= after.left - 0.5 && placed.right <= after.right + 0.5 }
  })
  expect(band, `${label}: sits in a scrolling table`).not.toBeNull()
  expect(band!.width, `${label}: the band between the frozen columns can hold the control`).toBeGreaterThanOrEqual(band!.control)
  expect(band!.inside, `${label}: scrolled into the clear band`).toBe(true)
}
