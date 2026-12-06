import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// List toolbars fit onto one line (composables/useToolbarFit.ts; owner, 6 December: the two-row toolbar left "左上角空，
// 右下角空"; keep the buttons on one line unless nothing else fits, on every peer page). Wide enough, every control sits
// on one row; where nothing fits (a phone), every wrapped row runs from edge to edge.
const PAGES = ['/admin/proxies', '/admin/users', '/admin/redeem', '/admin/promo-codes', '/admin/announcements', '/admin/groups', '/admin/subscriptions']

async function rows(page: Page) {
  return page.locator('[data-ag-toolbar]').first().evaluate((section) => {
    const edge = section.getBoundingClientRect()
    const boxes = [...section.querySelectorAll<HTMLElement>('button, a.btn, .select-trigger, input:not([type="checkbox"])')]
      .filter((el) => el.offsetParent !== null && !el.parentElement?.closest('button, .select-trigger') && !el.closest('[role="menu"], [role="listbox"]'))
      .map((el) => el.getBoundingClientRect())
      .filter((box) => box.width > 0)
    const lines = new Map<number, { left: number; right: number }>()
    for (const box of boxes) {
      const key = Math.round(box.top)
      const line = lines.get(key) ?? { left: Infinity, right: -Infinity }
      lines.set(key, { left: Math.min(line.left, box.left), right: Math.max(line.right, box.right) })
    }
    return { fit: section.getAttribute('data-ag-fit'), overflow: section.scrollWidth > section.clientWidth + 1, lines: [...lines.values()].map((line) => ({ left: line.left - edge.left, right: edge.right - line.right })) }
  })
}

for (const path of PAGES) {
  test(`${path} keeps its toolbar on one line on a laptop and fills every row on a phone`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(path, { waitUntil: 'networkidle' })
    const wide = await rows(page)
    expect(wide.overflow).toBe(false)
    expect(wide.lines, `${path} at 1280px: ${JSON.stringify(wide)}`).toHaveLength(1)
    // Compressed buttons keep their names.
    for (const button of await page.locator('[data-ag-fit-compact]').all()) {
      expect((await button.getAttribute('title'))?.trim() || (await button.textContent())?.trim()).toBeTruthy()
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await expect.poll(async () => (await rows(page)).overflow).toBe(false)
    const narrow = await rows(page)
    if (narrow.lines.length > 1) {
      expect(narrow.fit).toBe('fill')
      for (const line of narrow.lines) {
        expect(line.left).toBeLessThanOrEqual(1)
        expect(line.right).toBeLessThanOrEqual(1)
      }
    }
  })
}
