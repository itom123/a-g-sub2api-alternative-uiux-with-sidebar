/**
 * Marks icon-only buttons so ag-system.css can size their targets consistently.
 *
 * Many upstream views render `.btn` buttons that hold only an icon, without the `btn-icon` class, and
 * toolbar buttons such as "列设置" hide their label below a breakpoint (`hidden md:inline`). CSS cannot
 * see text nodes or tell which label is displayed, so this observer sets `data-ag-icon-only` on every
 * `.btn` that shows a direct svg and no text, and clears it when a label shows again. A label counts as
 * hidden when it is not displayed or is `sr-only`. Stretched buttons (w-full, flex-1, grow) are never squared.
 */
import { markRefreshButtons, updateRefreshButtons } from './refreshButtons'
import { fitSegmentedControls, SEGMENT_GROUPS, releaseSegmentedControls, watchSegmentedControls } from './segmentedFit'

export const ICON_ONLY_ATTRIBUTE = 'data-ag-icon-only'

const STRETCHED = /(^|\s)(w-full|flex-1|grow)(\s|$)/

function showsText(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) return Boolean(node.textContent?.trim())
  if (node.nodeType !== Node.ELEMENT_NODE) return false
  const el = node as Element
  if (el.tagName.toLowerCase() === 'svg' || el.classList.contains('sr-only') || !el.textContent?.trim()) return false
  return getComputedStyle(el).display !== 'none'
}

export function isIconOnlyButton(el: Element): boolean {
  if (STRETCHED.test(el.getAttribute('class') ?? '')) return false
  const nodes = Array.from(el.childNodes)
  const hasIcon = nodes.some((node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName.toLowerCase() === 'svg')
  return hasIcon && !nodes.some(showsText)
}

export function markIconOnlyButtons(root: ParentNode = document): void {
  // Reuse the same visible-label decision for upstream inline copy/utility
  // actions. Canonical glyphs identify these; arbitrary SVG data/brands do not.
  updateIconOnlyButtons(Array.from(root.querySelectorAll(ICON_BUTTONS)))
}

const ICON_BUTTONS = '.btn, button:has(> .ag-icon), [data-ag-icon-only]'
const BUTTONS = 'button, a[role="button"], .btn'
const CONTROLS = BUTTONS + ', ' + SEGMENT_GROUPS

function updateIconOnlyButtons(buttons: Element[]) {
  // Read every button first, then write, so style reads never interleave with attribute changes.
  const iconOnly = buttons.map(isIconOnlyButton)
  buttons.forEach((el, index) => {
    if (el.hasAttribute(ICON_ONLY_ATTRIBUTE) !== iconOnly[index]) el.toggleAttribute(ICON_ONLY_ATTRIBUTE, iconOnly[index])
  })
}

/** Keeps the marks current as views render and breakpoints change; returns a function that stops observing. */
export function observeIconOnlyButtons(root: HTMLElement = document.body): () => void {
  let stopped = false
  let scheduled = false
  let frame = 0
  const dirty = new Set<Element>()
  let full = true

  const run = () => {
    scheduled = false
    if (stopped) return
    if (full) {
      full = false
      dirty.clear()
      markIconOnlyButtons(root)
      markRefreshButtons(root)
      fitSegmentedControls(root)
      return
    }
    const controls = Array.from(dirty).filter(el => root.contains(el))
    dirty.clear()
    updateIconOnlyButtons(controls.filter(el => el.matches(ICON_BUTTONS)))
    updateRefreshButtons(controls.filter(el => el.matches('button, a[role="button"]')))
    watchSegmentedControls(controls.filter((el): el is HTMLElement => el instanceof HTMLElement && el.matches(SEGMENT_GROUPS)))
  }

  const schedule = () => {
    if (stopped || scheduled) return
    scheduled = true
    frame = requestAnimationFrame(run)
  }
  const remeasure = () => {
    full = true
    schedule()
  }
  // A counter, tooltip, chart or logo can change many times per second.
  // Only inspect new controls and controls whose own content changed.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (node instanceof HTMLElement && !root.contains(node)) releaseSegmentedControls(node)
      }
      if (full) continue
      const host = record.target instanceof Element ? record.target : record.target.parentElement
      const button = host?.closest(BUTTONS)
      const group = host?.closest(SEGMENT_GROUPS)
      if (button) dirty.add(button)
      if (group) dirty.add(group)
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        if (node.matches(CONTROLS)) dirty.add(node)
        node.querySelectorAll(CONTROLS).forEach(control => dirty.add(control))
      }
    }
    if (dirty.size) schedule()
  })
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  window.addEventListener('resize', remeasure)
  const fonts = root.ownerDocument.fonts
  fonts?.addEventListener('loadingdone', remeasure)
  void fonts?.ready.then(remeasure)
  run()
  return () => {
    stopped = true
    observer.disconnect()
    dirty.clear()
    releaseSegmentedControls(root)
    window.removeEventListener('resize', remeasure)
    fonts?.removeEventListener('loadingdone', remeasure)
    if (scheduled) cancelAnimationFrame(frame)
    scheduled = false
  }
}
