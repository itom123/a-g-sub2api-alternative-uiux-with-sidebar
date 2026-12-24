import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { enterDialog } from '@/utils/dialogFocus'

/** The keyboard stays with the reader, as in the code dialog (OtpDialog). The field marked `autofocus` has it when the sheet
    opens, also when it was off until the settings came. A control is off while it waits, and a step gives way to the next one;
    each time the browser takes the keyboard away: it comes back to the same control, or goes to the first one of the new step.
    Not on a touch screen: there the keys would stand over the answer. */
export function useKeptKeyboard(sheet: Ref<HTMLElement | null>): void {
  let held: HTMLElement | null = null
  let untouched = true
  let changes: MutationObserver | undefined

  const nobody = () => !document.activeElement || document.activeElement === document.body

  function give(): void {
    if (!sheet.value || !nobody()) return
    if (untouched) {
      sheet.value.querySelector<HTMLElement>('[autofocus]:enabled')?.focus({ preventScroll: true })
    } else if (held?.isConnected) {
      if (!held.matches(':disabled')) held.focus({ preventScroll: true })
    } else if (held) {
      // The head stays while the steps change; the step is what stands under it.
      for (const part of sheet.value.querySelectorAll<HTMLElement>(':scope > :not(header)')) if (nobody()) enterDialog(part)
      if (!nobody()) document.activeElement?.scrollIntoView?.({ block: 'nearest' })
    }
  }

  function take({ target }: FocusEvent): void {
    untouched = false
    held = target instanceof HTMLElement && sheet.value?.contains(target) ? target : null
  }

  // The reader left it himself (a press on the paper): nothing comes back. A window in the background keeps its place.
  function leave({ target }: FocusEvent): void {
    queueMicrotask(() => {
      if (held && target === held && held.isConnected && !held.matches(':disabled') && document.activeElement !== held) held = null
    })
  }

  onMounted(() => {
    if (!sheet.value || window.matchMedia?.('(pointer: coarse)')?.matches) return
    document.addEventListener('focusin', take)
    document.addEventListener('focusout', leave)
    changes = new MutationObserver(give)
    changes.observe(sheet.value, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
    give()
  })
  onBeforeUnmount(() => {
    document.removeEventListener('focusin', take)
    document.removeEventListener('focusout', leave)
    changes?.disconnect()
  })
}
