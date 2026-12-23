const selector = [
  'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea',
  'summary', '[tabindex]', '[contenteditable="true"]'
].join(',')

function canTabTo(element: HTMLElement) {
  if (element.tabIndex < 0 || element.matches(':disabled') ||
      element.closest('[hidden], [inert], [aria-hidden="true"]')) return false
  if (typeof element.checkVisibility === 'function') return element.checkVisibility({ visibilityProperty: true })
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return true
}

function stops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(canTabTo)
}

export function enterDialog(panel: HTMLElement) {
  if (panel.contains(document.activeElement)) return
  const first = Array.from(panel.querySelectorAll<HTMLElement>(selector)).find(canTabTo)
  ;(first ?? panel).focus({ preventScroll: true })
}

/** Wrap at each edge. A teleported list can first return focus to its trigger. */
export function keepTabInDialog(event: KeyboardEvent, panel: HTMLElement) {
  const active = document.activeElement
  if (active && !panel.contains(active) && active.closest('[role="listbox"], [role="menu"], [role="dialog"], .select-dropdown-portal')) return
  const list = stops(panel)
  const first = list[0]
  const last = list[list.length - 1]
  if (active && panel.contains(active) && active !== panel && first &&
      active !== (event.shiftKey ? first : last)) return
  event.preventDefault()
  const target = event.shiftKey ? last : first
  ;(target ?? panel).focus()
}
