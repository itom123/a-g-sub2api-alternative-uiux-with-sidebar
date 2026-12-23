import { keepTabInDialog } from '@/utils/dialogFocus'

export const MENU_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Share arrow, Home, End and Tab behavior for popup menus. */
export function navigateMenu(event: KeyboardEvent, panel: HTMLElement, close: (restore: boolean) => void) {
  if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  const list = Array.from(panel.querySelectorAll<HTMLElement>(MENU_FOCUSABLE))
  const current = list.indexOf(document.activeElement as HTMLElement)
  const field = event.target instanceof HTMLElement ? event.target.closest('input, textarea, select') : null
  const typing = Boolean(field)
  // Arrow keys belong to a field that uses them itself (a number, date or select); a search box hands them to the list.
  if (field && !(field instanceof HTMLInputElement && ['text', 'search'].includes(field.type)) && event.key.startsWith('Arrow')) return
  const focusAt = (index: number) => {
    if (!list.length) return
    event.preventDefault()
    list[(index + list.length) % list.length]?.focus()
  }
  switch (event.key) {
    case 'ArrowDown':
      focusAt(current + 1)
      break
    case 'ArrowUp':
      focusAt(current < 0 ? list.length - 1 : current - 1)
      break
    case 'Home':
      if (!typing) focusAt(0)
      break
    case 'End':
      if (!typing) focusAt(list.length - 1)
      break
    case 'Tab':
      if (panel.getAttribute('role') === 'dialog') {
        keepTabInDialog(event, panel)
        return
      }
      // Leave the menu where it was opened: Tab carries on after the trigger, Shift+Tab lands on it.
      if (event.shiftKey) event.preventDefault()
      close(true)
      break
  }
}
