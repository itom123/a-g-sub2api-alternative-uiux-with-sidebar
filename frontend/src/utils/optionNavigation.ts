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
