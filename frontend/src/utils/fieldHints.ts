/**
 * A hint that fits in the line of its field's name stands there, at the right end, and covers nothing. A longer one hangs
 * under the field (ag-overlays.css §7). It is measured when the pointer or the focus comes, because names, languages and
 * widths change.
 */
const GAP = 16

function place(field: Element, hint: HTMLElement): void {
  const name = field.querySelector<HTMLElement>(':scope > label, :scope > .input-label')
  delete hint.dataset.beside
  if (!name || field.classList.contains('ag-setting')) return
  const line = name.getBoundingClientRect()
  const box = field.getBoundingClientRect()
  if (!line.height || line.top - box.top > 2) return
  // The line may hold more than the name: a language choice, a link, a count.
  const taken = [...field.children].some(child => child !== name && child !== hint && child.getBoundingClientRect().top < line.bottom - 4)
  const words = document.createRange()
  words.selectNodeContents(name)
  const end = words.getBoundingClientRect().right
  hint.dataset.beside = ''
  const wide = hint.getBoundingClientRect().width
  if (taken || !wide || end + GAP + wide > box.right) delete hint.dataset.beside
}

function onReach(event: Event): void {
  for (let field = event.target instanceof Element ? event.target : null; field && field !== document.body; field = field.parentElement) {
    for (const child of field.children) {
      if (child.classList.contains('input-hint') && child instanceof HTMLElement && !child.hasAttribute('data-keep') && child.getAttribute('role') !== 'alert') place(field, child)
    }
  }
}

export function observeFieldHints(root: Document = document): () => void {
  root.addEventListener('focusin', onReach)
  root.addEventListener('pointerover', onReach, { passive: true })
  return () => {
    root.removeEventListener('focusin', onReach)
    root.removeEventListener('pointerover', onReach)
  }
}
