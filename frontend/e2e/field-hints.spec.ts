import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

// Owner, 6 December 2026: switches were "blocking texts". What a switch does stands in its own row: it covers nothing,
// and on a desktop no row moves for it.
for (const locale of ['zh', 'en'] as const) test(`hints of switches stay in their rows · ${locale}`, async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', locale)
  await page.goto('/admin/settings')
  await page.locator('#settings-tab-gateway').click()
  const hints = page.locator('.ag-setting > .input-hint:not([data-keep]):visible')
  await expect(hints.first()).toBeAttached()
  const phone = info.project.name === 'phone'
  for (const hint of await hints.all()) {
    const row = hint.locator('xpath=..')
    const button = row.locator('button, input').first()
    if (!await button.isVisible()) continue
    const before = (await row.boundingBox())!
    await button.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(hint).toHaveCSS('opacity', '1')
    const [now, words] = [(await row.boundingBox())!, (await hint.boundingBox())!]
    if (!phone) expect(now.height, await hint.innerText()).toBeCloseTo(before.height, 0)
    expect(words.x).toBeGreaterThanOrEqual(now.x - 1)
    expect(words.x + words.width).toBeLessThanOrEqual(now.x + now.width + 1)
    expect(words.y).toBeGreaterThanOrEqual(now.y - 5)
    expect(words.y + words.height).toBeLessThanOrEqual(now.y + now.height + 5)
  }
})
