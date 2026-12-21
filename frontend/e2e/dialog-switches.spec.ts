import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Switches in dialogs (owner, 6 December: "toggling system such as 模型白名单 is blocking texts, such ui issues exist
// across 击入画面 here and there"). A switch keeps its own width, never drawing its track or word over the text beside
// it, and a setting row puts its title and switch on one line with the hint underneath at full width.

async function switchReport(page: Page) {
  return page.locator('[role="dialog"]').last().evaluate((dialog) => {
    const switches = [...dialog.querySelectorAll<HTMLElement>('.ag-switch')].filter((el) => el.getClientRects().length)
    const texts = [...dialog.querySelectorAll<HTMLElement>('p, label, span, h3, h4')].filter((el) => el.getClientRects().length && [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()))
    const problems: string[] = []
    // What is on screen: a box cut by every scrolling ancestor (the dialog body clips what scrolls under its header).
    const clipped = (el: Element, box: { left: number; right: number; top: number; bottom: number }) => {
      let { left, right, top, bottom } = box
      for (let node = el.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
        const clip = node.getBoundingClientRect()
        left = Math.max(left, clip.left); right = Math.min(right, clip.right); top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom)
      }
      return right - left > 1 && bottom - top > 1 ? { left, right, top, bottom } : null
    }
    for (const control of switches) {
      const own = control.getBoundingClientRect()
      const parts = [...control.querySelectorAll<HTMLElement>('*')].map((el) => el.getBoundingClientRect())
      const left = Math.min(own.left, ...parts.map((box) => box.left))
      const right = Math.max(own.right, ...parts.map((box) => box.right))
      if (own.left - left > 1 || right - own.right > 1) problems.push(`squeezed: ${control.textContent?.trim()}`)
      const seen = clipped(control, { left, right, top: own.top, bottom: own.bottom })
      if (!seen) continue
      for (const text of texts) {
        if (control.contains(text) || text.contains(control)) continue
        const range = document.createRange()
        range.selectNodeContents(text)
        for (const raw of range.getClientRects()) {
          const box = clipped(text, raw)
          if (!box) continue
          const x = Math.min(seen.right, box.right) - Math.max(seen.left, box.left)
          const y = Math.min(seen.bottom, box.bottom) - Math.max(seen.top, box.top)
          if (x > 1 && y > 1) problems.push(`over text: ${text.textContent?.trim().slice(0, 30)}`)
        }
      }
    }
    return { count: switches.length, problems }
  })
}

for (const width of [1146, 768, 390]) {
  test(`dialog switches never cover their text at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width, height: 900 })
    // The create-group dialog and the edit-user dialog both hold several switch rows.
    const dialogs = [
      ['/admin/groups', (p: Page) => p.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).first()],
      // Rows become cards on narrow screens, so the first visible 编辑 wherever the list puts it.
      ['/admin/users', (p: Page) => p.getByRole('button', { name: '编辑', exact: true }).locator('visible=true').first()],
    ] as const
    for (const [path, opener] of dialogs) {
      await page.goto(path, { waitUntil: 'networkidle' })
      await opener(page).click()
      const dialog = page.locator('[role="dialog"]').last()
      await expect(dialog).toBeVisible()
      // Turn every switch on, so the sections they reveal are checked too.
      for (let i = 0; i < 12; i++) {
        const off = dialog.locator('.ag-switch[aria-checked="false"]').first()
        if (!(await off.count())) break
        await off.click()
      }
      const report = await switchReport(page)
      expect(report.count, `${path}: switches found`).toBeGreaterThan(0)
      expect(report.problems, `${path} at ${width}px`).toEqual([])
      await page.keyboard.press('Escape')
    }
  })
}

test('a setting row keeps its title and switch on one line and its hint underneath', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the width is set here')
  await prepare(page, 'light', true, 'admin', 'zh')
  await page.setViewportSize({ width: 1146, height: 900 })
  await page.goto('/admin/groups', { waitUntil: 'networkidle' })
  await page.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).click()
  const dialog = page.locator('[role="dialog"]').last()
  const title = dialog.locator('label', { hasText: '模型白名单' }).first()
  const row = title.locator('xpath=ancestor::*[./*[contains(concat(" ", normalize-space(@class), " "), " ag-switch ")]][1]')
  await expect(row).toHaveCSS('display', 'grid')
  const titleBox = (await title.boundingBox())!
  const switchBox = (await row.locator('> .ag-switch').boundingBox())!
  const hintBox = (await row.locator('p').first().boundingBox())!
  const rowBox = (await row.boundingBox())!
  // Title and switch share the first line; the hint starts below them and runs the row's full width.
  expect(Math.abs((titleBox.y + titleBox.height / 2) - (switchBox.y + switchBox.height / 2))).toBeLessThanOrEqual(6)
  expect(hintBox.y).toBeGreaterThanOrEqual(switchBox.y + switchBox.height - 1)
  expect(hintBox.x + hintBox.width).toBeGreaterThan(rowBox.x + rowBox.width * 0.85)
})
