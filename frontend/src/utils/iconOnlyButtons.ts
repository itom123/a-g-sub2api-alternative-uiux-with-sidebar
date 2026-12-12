/**
 * Marks icon-only buttons so ag-system.css can size their targets consistently.
 *
 * Many upstream views render `.btn` buttons that hold only an icon, without the `btn-icon` class, and
 * toolbar buttons such as "列设置" hide their label below a breakpoint (`hidden md:inline`). CSS cannot
 * see text nodes or tell which label is displayed, so this observer sets `data-ag-icon-only` on every
 * `.btn` that shows a direct svg and no text, and clears it when a label shows again. A label counts as
 * hidden when it is not displayed or is `sr-only`. Stretched buttons (w-full, flex-1, grow) are never squared.
 */
import { markRefreshButtons } from './refreshButtons'
import { fitSegmentedControls } from './segmentedFit'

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
  const buttons = Array.from(root.querySelectorAll('.btn, button:has(> .ag-icon)'))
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
  const run = () => {
    scheduled = false
    if (stopped) return
    markIconOnlyButtons(root)
    // Refresh buttons become the icon alone (utils/refreshButtons.ts); attribute writes only, as above.
    markRefreshButtons(root)
    // Segmented controls lay out on columns of their widest label, never breaking one (utils/segmentedFit.ts).
    fitSegmentedControls(root)
  }
  const schedule = () => {
    if (stopped || scheduled) return
    scheduled = true
    frame = requestAnimationFrame(run)
  }
  const observer = new MutationObserver(schedule)
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  window.addEventListener('resize', schedule)
  // A webfont can widen labels without changing the group's width or DOM.
  // Reuse the existing fit after initial fonts settle and after later loads.
  const fonts = root.ownerDocument.fonts
  fonts?.addEventListener('loadingdone', schedule)
  void fonts?.ready.then(schedule)
  run()
  return () => {
    stopped = true
    observer.disconnect()
    window.removeEventListener('resize', schedule)
    fonts?.removeEventListener('loadingdone', schedule)
    if (scheduled) cancelAnimationFrame(frame)
    scheduled = false
  }
}
