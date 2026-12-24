/** Arrow keys activate a tab or radio through the same handler used for a click. */
export function navigateOptions(event: KeyboardEvent) {
  if (event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
  const group = event.currentTarget
  const target = event.target
  if (!(group instanceof HTMLElement) || !(target instanceof Element)) return
  const tabs = group.getAttribute('role') === 'tablist'
  const vertical = group.getAttribute('aria-orientation') === 'vertical'
  const current = target.closest<HTMLButtonElement>(tabs ? 'button[role="tab"]' : 'button[role="radio"]')
  if (!current || current.closest('[role="tablist"], [role="radiogroup"]') !== group) return
  if (tabs && (vertical ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']).includes(event.key)) return
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  const options = Array.from(group.querySelectorAll<HTMLButtonElement>(tabs ? 'button[role="tab"]' : 'button[role="radio"]'))
    .filter(button => !button.matches(':disabled, [aria-disabled="true"]') &&
      button.closest('[role="tablist"], [role="radiogroup"]') === group &&
      !button.closest('[hidden], [inert]') && getComputedStyle(button).display !== 'none')
  const index = options.indexOf(current)
  if (index < 0) return
  event.preventDefault()
  const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
  const next = event.key === 'Home' ? options[0] : event.key === 'End' ? options.at(-1)
    : options[(index + step + options.length) % options.length]
  if (!next || next === current) return
  next.focus({ preventScroll: true })
  next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  next.click()
}

/** Move focus through button choices, rooms or segments. Only Enter, Space or a click can change the form. */
export function focusChoice(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  const current = event.target
  const selector = ':is(button.ag-choice, .ag-segmented > button)[aria-pressed]'
  if (!(current instanceof HTMLButtonElement) || !current.matches(selector)) return
  // Platform rows share a CSS grid. Other groups are direct siblings.
  const grid = current.closest('.ag-platform-grid')
  const group = grid || current.parentElement
  if (!group) return
  const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>(selector))
    .filter(button => (grid || button.parentElement === group) &&
      !button.matches(':disabled, [aria-disabled="true"]') && !button.closest('[inert], [hidden]'))
    .map(button => ({ button, box: button.getBoundingClientRect() }))
    .filter(({ box }) => box.width && box.height)
  const index = buttons.findIndex(row => row.button === current)
  if (index < 0 || buttons.length < 2) return
  let next: HTMLButtonElement | undefined
  if (event.key === 'Home') next = buttons[0].button
  else if (event.key === 'End') next = buttons.at(-1)?.button
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    next = buttons[index + (event.key === 'ArrowLeft' ? -1 : 1)]?.button
  } else {
    // Re-evaluate the row after resizing. The last row may have fewer cells.
    const here = buttons[index].box
    const sign = event.key === 'ArrowUp' ? -1 : 1
    const columnDistance = (box: DOMRect) => Math.abs(box.left + box.width / 2 - (here.left + here.width / 2))
    next = buttons.filter(({ box }) => sign * (box.top - here.top) > 1)
      .sort((a, b) => sign * (a.box.top - b.box.top) || columnDistance(a.box) - columnDistance(b.box))[0]?.button
  }
  if (!next || next === current) return
  event.preventDefault()
  next.focus({ preventScroll: true })
  next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}
