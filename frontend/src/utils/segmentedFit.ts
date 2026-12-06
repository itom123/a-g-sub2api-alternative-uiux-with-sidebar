/**
 * Segmented controls never break a label (owner, 6 December 2026: "THIS MONTH which takes two lines, which is a very
 * ugly move"; the runway's "Selected range" had even split mid-word on a phone).
 *
 * A segmented control that fills a width (display: grid: every control on phones, the account page's controls
 * everywhere) is laid out on equal columns of its widest label: as many columns as fit, then the fewest that still need
 * the same number of rows, and a shorter last row shares the full width (the toolbar fill rule, useToolbarFit). Labels
 * are measured with a Range, so nothing is laid out to measure them. The result is written as `data-ag-seg-cols` and
 * two custom properties that ag-system.css reads; a control whose labels all fit on one row keeps its own layout.
 */
import { balancedColumns } from '@/composables/useToolbarFit'

export const SEGMENT_COLS_ATTRIBUTE = 'data-ag-seg-cols'
const GROUPS = '.ag-segmented, .tabs'
const GAP = 1

function labelWidth(el: HTMLElement): number {
  const range = document.createRange()
  range.selectNodeContents(el)
  const text = range.getBoundingClientRect().width
  const style = getComputedStyle(el)
  return Math.ceil(text + parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0') + 2)
}

export interface SegmentLayout { columns: number; spans: number[] }

/** Columns and spans for `count` segments whose widest needs `widest` px in `available` px; null when one row fits. */
export function segmentLayout(count: number, widest: number, available: number): SegmentLayout | null {
  const fit = Math.max(1, Math.floor((available + GAP) / (widest + GAP)))
  if (fit >= count) return null
  const columns = balancedColumns(count, fit)
  const rows = Math.ceil(count / columns)
  const last = count - (rows - 1) * columns
  if (last === columns) return { columns, spans: Array(count).fill(1) }
  // A shorter last row shares the width: columns × last tracks; full rows span `last`, the last row spans `columns`.
  return { columns: columns * last, spans: Array.from({ length: count }, (_, index) => (index >= count - last ? columns : last)) }
}

// A control's width also changes without a DOM change or a window resize (the sidebar opening or closing): each one is
// watched, and refitted when its width (not its height, which the fit itself changes) moves.
const widths = new WeakMap<Element, number>()
const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
  const moved = entries.filter((entry) => {
    const width = Math.round(entry.contentRect.width)
    if (widths.get(entry.target) === width) return false
    widths.set(entry.target, width)
    return true
  })
  if (moved.length) fitGroups(moved.map((entry) => entry.target as HTMLElement))
})

export function fitSegmentedControls(root: ParentNode = document): void {
  const groups = Array.from(root.querySelectorAll<HTMLElement>(GROUPS))
  for (const group of groups) {
    if (watcher && !widths.has(group)) {
      widths.set(group, Math.round(group.clientWidth))
      watcher.observe(group)
    }
  }
  fitGroups(groups)
}

function fitGroups(all: HTMLElement[]): void {
  const groups = all.filter((group) => group.isConnected && group.getClientRects().length > 0)
  // Read everything first, then write.
  const plans = groups.map((group) => {
    if (getComputedStyle(group).display !== 'grid') return { group, layout: null, items: [] as HTMLElement[] }
    const items = Array.from(group.children).filter((child): child is HTMLElement => child instanceof HTMLElement && child.getClientRects().length > 0)
    if (items.length < 2) return { group, layout: null, items }
    // Only a control whose labels do not fit is refitted (or one refitted before, to follow its width). A control
    // sized by its own labels never overflows and keeps its layout; its own width is not the room it could take.
    const overflowing = items.some((item) => item.scrollWidth > item.clientWidth + 1)
    if (!overflowing && !group.hasAttribute(SEGMENT_COLS_ATTRIBUTE)) return { group, layout: null, items }
    const widest = Math.max(...items.map(labelWidth))
    return { group, layout: segmentLayout(items.length, widest, group.clientWidth), items }
  })
  for (const { group, layout, items } of plans) {
    if (!layout) {
      if (group.hasAttribute(SEGMENT_COLS_ATTRIBUTE)) {
        group.removeAttribute(SEGMENT_COLS_ATTRIBUTE)
        group.style.removeProperty('--ag-seg-cols')
        for (const item of items) item.style.removeProperty('--ag-seg-span')
      }
      continue
    }
    if (group.getAttribute(SEGMENT_COLS_ATTRIBUTE) !== String(layout.columns)) group.setAttribute(SEGMENT_COLS_ATTRIBUTE, String(layout.columns))
    group.style.setProperty('--ag-seg-cols', String(layout.columns))
    items.forEach((item, index) => item.style.setProperty('--ag-seg-span', String(layout.spans[index])))
  }
}
