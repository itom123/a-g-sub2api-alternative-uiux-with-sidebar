import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { markIconOnlyButtons } from '@/utils/iconButtonSizing'

/**
 * Keeps a list page's toolbar (filters and actions) on one line by compressing it step by step, and wraps only when
 * nothing else fits (owner, 6 December: two rows left "左上角空，右下角空"; "应引入自动根据页面调整的压缩机制，尽可能让
 * 所有按钮保留在一行，除非特殊情况", for every peer page). TablePageLayout runs it on its filter and action sections.
 *
 * Steps, each tried only if the one before still wraps (data-ag-fit on the section; styles in ag-system.css):
 *   tight    – gaps between controls step down to 7px and text buttons to 12px side padding;
 *   compact  – secondary buttons that carry an icon show only the icon (a square); the label stays the accessible
 *              name and becomes the tooltip;
 *   squeeze  – rows stop wrapping and search and select fields shrink, never below a usable width;
 *   primary  – the primary button shows only its icon too.
 * If even that wraps (a phone), the toolbar wraps with every row filled (`fill`), so no corner is left empty. Each
 * group of controls (the filters, the actions) then becomes a balanced grid (owner, 6 December: the filled rows still
 * showed "unnecessary variation of box sizing"): every box in a group has the same width, sized from the group's
 * widest control so no label is cut, and the column count is the most that fit, lowered while that leaves the same
 * number of rows, so rows are as full as possible. A last row with fewer boxes shares its whole width evenly.
 */
const STEPS = ['tight', 'tight compact', 'tight compact squeeze', 'tight compact squeeze primary'] as const
const CONTROLS = 'button, a.btn, select, .select-trigger, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'
const FIELDS = 'select, .select-trigger, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'
/** A field narrower than this is no longer usable; squeezing stops before it. */
const MIN_FIELD = 112
const COMPACT = 'data-ag-fit-compact'
/** Wrapping rows of controls that fill mode turns into balanced grids. */
const GROUPS = ":is([class~='flex-wrap'], [class~='flex-wrap-reverse'], [class~='sm:flex-wrap'], [class~='md:flex-wrap'], [class~='lg:flex-wrap'])"
const GRID = 'data-ag-fit-grid'
/** Gap between boxes in a balanced grid (--ag-space-04). */
const GRID_GAP = 12
const TITLE_SET = 'data-ag-fit-title'

function visibleControls(root: HTMLElement): DOMRect[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CONTROLS))
    .filter((el) => el.offsetParent !== null && !el.closest('[role="menu"], [role="listbox"], [role="dialog"]'))
    .filter((el) => {
      // A control drawn inside another (a clear button inside the search field) is part of that field.
      const parent = el.parentElement?.closest<HTMLElement>(CONTROLS)
      return !parent || parent === el
    })
    .map((el) => el.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0)
}

/** One line: every control within one control's height of the others, none overlapping, nothing spilling out. */
export function sitsOnOneLine(root: HTMLElement): boolean {
  const boxes = visibleControls(root)
  if (!boxes.length) return true
  const top = Math.min(...boxes.map((box) => box.top))
  const bottom = Math.max(...boxes.map((box) => box.bottom))
  const tallest = Math.max(...boxes.map((box) => box.height))
  if (bottom - top > tallest + 4) return false
  if (root.scrollWidth > root.clientWidth + 1) return false
  const sorted = [...boxes].sort((a, b) => a.left - b.left)
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1]
    // Controls nested in one box (an icon button inside a field) share space; only side-by-side boxes must not overlap.
    if (sorted[i].left < previous.right - 1 && sorted[i].right > previous.right + 1 && sorted[i].top < previous.bottom) return false
  }
  const fields = Array.from(root.querySelectorAll<HTMLElement>(FIELDS)).filter((el) => el.offsetParent !== null)
  return fields.every((field) => {
    if (field.closest('.ag-table-actions, [data-ag-icon-only]')) return true
    if (field.getBoundingClientRect().width < MIN_FIELD) return false
    // The search and clear icons can leave too little room even at the minimum width.
    if (field instanceof HTMLInputElement && field.dataset.agShortPrompt) {
      return promptFits(field, field.dataset.agShortPrompt)
    }
    // Count the label after padding, the chevron and an optional clear button.
    const label = field.querySelector<HTMLElement>('.select-value')
    return !label || label.scrollWidth <= label.clientWidth + 1
  })
}

function hasIconAndLabel(button: Element): boolean {
  const nodes = Array.from(button.childNodes)
  const icon = nodes.some((node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName.toLowerCase() === 'svg')
  const label = nodes.some((node) => node.nodeType === Node.TEXT_NODE ? Boolean(node.textContent?.trim()) : node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName.toLowerCase() !== 'svg' && Boolean((node as Element).textContent?.trim()))
  return icon && label
}

function setCompact(root: HTMLElement, primary: boolean): void {
  for (const button of Array.from(root.querySelectorAll<HTMLElement>('.btn'))) {
    const wanted = (primary || !button.classList.contains('btn-primary')) && !button.hasAttribute('data-ag-icon-only') && hasIconAndLabel(button)
    if (!wanted) continue
    button.setAttribute(COMPACT, '')
    if (!button.getAttribute('title')) {
      button.setAttribute('title', (button.textContent ?? '').replace(/\s+/g, ' ').trim())
      button.setAttribute(TITLE_SET, '')
    }
  }
}

function clearCompact(root: HTMLElement): void {
  for (const button of Array.from(root.querySelectorAll<HTMLElement>(`[${COMPACT}]`))) {
    button.removeAttribute(COMPACT)
    if (button.hasAttribute(TITLE_SET)) {
      button.removeAttribute('title')
      button.removeAttribute(TITLE_SET)
    }
  }
}

function controlsIn(item: HTMLElement): HTMLElement[] {
  const all = item.matches(CONTROLS) ? [item] : Array.from(item.querySelectorAll<HTMLElement>(CONTROLS))
  return all.filter((el) => el.getClientRects().length > 0 && !el.closest('[role="menu"], [role="listbox"], [role="dialog"]'))
    .filter((el) => { const parent = el.parentElement?.closest<HTMLElement>(CONTROLS); return !parent || parent === el || !item.contains(parent) })
}

/** The boxes of a group that fill mode can lay out evenly, or null when the group holds groups or composite boxes. */
function gridItems(group: HTMLElement): HTMLElement[] | null {
  const items = Array.from(group.children).filter((child): child is HTMLElement => child instanceof HTMLElement && child.getClientRects().length > 0)
  if (items.length < 2) return null
  for (const item of items) {
    if (item.matches(GROUPS) || item.querySelector(GROUPS)) return null
    const count = controlsIn(item).length
    if (count < 1 || count > 2) return null
  }
  return items
}

/** Columns for n boxes: the most that fit, then the fewest that still need the same number of rows. */
export function balancedColumns(count: number, fit: number): number {
  const most = Math.max(1, Math.min(count, fit))
  const rows = Math.ceil(count / most)
  return Math.ceil(count / rows)
}

function clearGrids(root: HTMLElement): void {
  for (const group of Array.from(root.querySelectorAll<HTMLElement>(`[${GRID}]`))) {
    group.removeAttribute(GRID)
    group.style.removeProperty('--ag-fit-cols')
    for (const item of Array.from(group.children) as HTMLElement[]) item.style?.removeProperty('--ag-fit-span')
  }
}

function balanceGroups(root: HTMLElement): void {
  for (const group of Array.from(root.querySelectorAll<HTMLElement>(GROUPS))) {
    const items = gridItems(group)
    if (!items) continue
    // Measure every box at its own content width, then lay the group out on equal columns of the widest.
    group.setAttribute(GRID, 'measure')
    const widest = Math.max(...items.map((item) => Math.ceil(item.getBoundingClientRect().width)))
    group.setAttribute(GRID, '')
    const available = group.getBoundingClientRect().width
    const columns = balancedColumns(items.length, Math.floor((available + GRID_GAP) / (widest + GRID_GAP)))
    const rows = Math.ceil(items.length / columns)
    const last = items.length - (rows - 1) * columns
    // A shorter last row shares the full width: the grid has columns × last tracks; boxes span `last` of them, and
    // the last row's boxes span `columns`.
    const tracks = last === columns ? columns : columns * last
    group.style.setProperty('--ag-fit-cols', String(tracks))
    items.forEach((item, index) => {
      const span = last === columns ? 1 : index >= items.length - last ? columns : last
      item.style.setProperty('--ag-fit-span', String(span))
    })
  }
}

function apply(root: HTMLElement, step: string | null): void {
  clearCompact(root)
  clearGrids(root)
  if (step === null) root.removeAttribute('data-ag-fit')
  else root.setAttribute('data-ag-fit', step)
  if (step?.includes('compact')) setCompact(root, step.includes('primary'))
}

/** Picks the lightest step that keeps the toolbar on one line, or `fill` when none does. Returns the step chosen. */
export function fitToolbar(root: HTMLElement): string | null {
  apply(root, null)
  // The shared list toolbar is a grid of equal rooms (RecordToolbar.vue): every control already fits its own.
  if (root.querySelector('.ag-record-toolbar')) return null
  // A wider toolbar can reveal labels that the previous layout hid.
  // Refresh these buttons before measuring the first row.
  markIconOnlyButtons(root)
  if (sitsOnOneLine(root)) return null
  for (const step of STEPS) {
    apply(root, step)
    if (sitsOnOneLine(root)) return step
  }
  apply(root, 'fill')
  balanceGroups(root)
  return 'fill'
}

// Measure the prompt after the toolbar has chosen its layout. Only the hint
// changes. The full label remains available to screen readers and on hover.
let textMeasure: CanvasRenderingContext2D | null = null

function promptFits(field: HTMLInputElement, text: string): boolean {
  if (!textMeasure) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    textMeasure = canvas.getContext('2d')
    if (!textMeasure) return true
  }
  const style = getComputedStyle(field)
  const room = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  textMeasure.font = style.font || [style.fontWeight, style.fontSize, style.fontFamily].join(' ')
  return textMeasure.measureText(text).width <= room - 1
}

function fitSearchPrompts(root: HTMLElement) {
  for (const field of root.querySelectorAll<HTMLInputElement>('input[data-ag-short-prompt]')) {
    const full = field.getAttribute('aria-label') || field.title
    const short = field.dataset.agShortPrompt
    if (!full || !short || !field.clientWidth) continue
    const prompt = promptFits(field, full) ? full : short
    if (field.placeholder !== prompt) field.placeholder = prompt
  }
}

/** Runs fitToolbar on each element now and whenever its size or contents change. */
export function useToolbarFit(targets: Array<Ref<HTMLElement | null>>): void {
  let disposed = false
  let frame = 0
  let resize: ResizeObserver | null = null
  let mutations: MutationObserver | null = null
  const widths = new WeakMap<HTMLElement, number>()
  const run = () => {
    frame = 0
    for (const target of targets) {
      if (!target.value) continue
      fitToolbar(target.value)
      fitSearchPrompts(target.value)
    }
  }
  const schedule = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(run)
  }
  // A canvas made before the typeface was there goes on measuring with the fallback.
  const measureAgain = () => {
    textMeasure = null
    schedule()
  }
  onMounted(() => {
    run()
    if (typeof ResizeObserver !== 'undefined') {
      // Only a change of width can change what fits; height changes are the fitting's own result.
      resize = new ResizeObserver((entries) => {
        let changed = false
        for (const entry of entries) {
          const el = entry.target as HTMLElement
          const width = Math.round(entry.contentRect.width)
          if (widths.get(el) !== width) {
            widths.set(el, width)
            changed = true
          }
        }
        if (changed) run()
      })
      for (const target of targets) if (target.value) resize.observe(target.value)
    }
    if (typeof MutationObserver !== 'undefined') {
      mutations = new MutationObserver(schedule)
      for (const target of targets) if (target.value) mutations.observe(target.value, {
        childList: true, subtree: true, characterData: true, attributeFilter: ['data-ag-short-prompt']
      })
    }
    document.fonts?.ready.then(measureAgain).catch(() => {})
    document.fonts?.addEventListener?.('loadingdone', measureAgain)
  })
  onBeforeUnmount(() => {
    disposed = true
    if (frame) cancelAnimationFrame(frame)
    resize?.disconnect()
    mutations?.disconnect()
    document.fonts?.removeEventListener?.('loadingdone', measureAgain)
  })
}
