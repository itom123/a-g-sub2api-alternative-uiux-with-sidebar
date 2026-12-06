import { onBeforeUnmount, onMounted, type Ref } from 'vue'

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
 * If even that wraps (a phone), the toolbar wraps with every row filled: the search grows across its row and the
 * actions share theirs (`fill`), so no corner is left empty.
 */
const STEPS = ['tight', 'tight compact', 'tight compact squeeze', 'tight compact squeeze primary'] as const
const CONTROLS = 'button, a.btn, select, .select-trigger, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'
const FIELDS = 'select, .select-trigger, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'
/** A field narrower than this is no longer usable; squeezing stops before it. */
const MIN_FIELD = 112
const COMPACT = 'data-ag-fit-compact'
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
  return fields.every((field) => field.getBoundingClientRect().width >= MIN_FIELD || field.closest('.ag-table-actions, [data-ag-icon-only]'))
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

function apply(root: HTMLElement, step: string | null): void {
  clearCompact(root)
  if (step === null) root.removeAttribute('data-ag-fit')
  else root.setAttribute('data-ag-fit', step)
  if (step?.includes('compact')) setCompact(root, step.includes('primary'))
}

/** Picks the lightest step that keeps the toolbar on one line, or `fill` when none does. Returns the step chosen. */
export function fitToolbar(root: HTMLElement): string | null {
  apply(root, null)
  if (sitsOnOneLine(root)) return null
  for (const step of STEPS) {
    apply(root, step)
    if (sitsOnOneLine(root)) return step
  }
  apply(root, 'fill')
  return 'fill'
}

/** Runs fitToolbar on each element now and whenever its size or contents change. */
export function useToolbarFit(targets: Array<Ref<HTMLElement | null>>): void {
  let frame = 0
  let resize: ResizeObserver | null = null
  let mutations: MutationObserver | null = null
  const widths = new WeakMap<HTMLElement, number>()
  const run = () => {
    frame = 0
    for (const target of targets) if (target.value) fitToolbar(target.value)
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(run)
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
      for (const target of targets) if (target.value) mutations.observe(target.value, { childList: true, subtree: true, characterData: true })
    }
    document.fonts?.ready.then(schedule).catch(() => {})
  })
  onBeforeUnmount(() => {
    if (frame) cancelAnimationFrame(frame)
    resize?.disconnect()
    mutations?.disconnect()
  })
}
