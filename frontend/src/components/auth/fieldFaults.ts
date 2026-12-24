import { nextTick } from 'vue'

/** A check that stopped a form sends the keyboard to the first field at fault, as the browser's own checks do; the message
    under the field is read out with it (aria-describedby). */
export function focusFirstFault(submit: Event): void {
  const form = submit.target
  if (!(form instanceof HTMLElement)) return
  void nextTick(() => form.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')?.focus())
}
