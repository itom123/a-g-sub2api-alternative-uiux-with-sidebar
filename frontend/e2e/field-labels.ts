import type { Locator } from '@playwright/test'

/** Native menus can cut a choice even when scrollWidth equals clientWidth. */
export function cutChoices(fields: Locator) {
  return fields.evaluateAll(async elements => {
    await document.fonts.ready
    const context = document.createElement('canvas').getContext('2d')!
    return elements.flatMap(element => {
      const select = element as HTMLSelectElement
      const style = getComputedStyle(select)
      context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
      const arrow = style.appearance === 'none' ? 0 : 16
      const space = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - arrow
      return Array.from(select.options, option => option.label)
        .filter(label => context.measureText(label).width > space + 1)
    })
  })
}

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
