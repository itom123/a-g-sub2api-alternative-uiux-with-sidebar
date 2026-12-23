import type { Locator } from '@playwright/test'

/** Check the browser's label association. A matching ID on a wrapper is not enough. */
export function labelIssues(root: Locator) {
  return root.evaluate(el => {
    const counts = new Map<string, number>()
    const issues: string[] = []
    for (const { id } of document.querySelectorAll('[id]')) counts.set(id, (counts.get(id) || 0) + 1)
    for (const label of el.querySelectorAll<HTMLLabelElement>('label[for]')) {
      if (!label.getClientRects().length) continue
      const control = label.control
      if (!control || !el.contains(control) || counts.get(label.htmlFor) !== 1) {
        issues.push(label.htmlFor + ' · ' + label.innerText.trim().slice(0, 60))
      }
    }
    return issues
  })
}
