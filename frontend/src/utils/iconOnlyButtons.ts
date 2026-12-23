import { markRefreshButtons, updateRefreshButtons } from './refreshButtons'
import { fitSegmentedControls, SEGMENT_GROUPS, releaseSegmentedControls, watchSegmentedControls } from './segmentedFit'
import { ICON_BUTTONS, markIconOnlyButtons, updateIconOnlyButtons } from './iconButtonSizing'

const BUTTONS = 'button, a[role="button"], .btn'
const CONTROLS = BUTTONS + ', ' + SEGMENT_GROUPS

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
