import { expect, test, type Locator } from '@playwright/test'
import { prepare, subscriptionFixtures } from './fixtures'

async function checkReadings(rows: Locator) {
  await expect(rows.first()).toBeVisible()
  expect(await rows.evaluateAll(items => items.every(item => {
    const text = document.createRange()
    text.selectNodeContents(item)
    const lines = [...text.getClientRects()].filter(r => r.width > 0)
    return new Set(lines.map(r => Math.round(r.top))).size === 1 &&
      lines.every(r => r.left > 0 && r.right < innerWidth + 1)
  }))).toBe(true)
}

for (const lang of ['en', 'zh'] as const) {
  test(`header panels take turns and return focus in order · ${lang}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    if (phone) await page.setViewportSize({ width: 320, height: 780 })
    await prepare(page, lang === 'zh' ? 'dark' : 'light', true, 'admin', lang, subscriptionFixtures)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const title = lang === 'zh' ? '更新通知' : 'Maintenance notice'
    await page.route('**/api/v1/announcements*', route => route.fulfill({ json: { code: 0, data: [{
      id: 71, title, content: 'A quiet maintenance window.', notify_mode: 'silent',
      created_at: '2026-04-20T12:00:00Z', updated_at: '2026-04-20T12:00:00Z',
    }] } }))
    await page.goto('/keys', { waitUntil: 'domcontentloaded' })
    const account = page.locator('.ag-header-account')
    const accountPanel = page.locator('#header-account-panel')
    const cash = page.getByTestId('header-cash-balance').getByRole('button')
    const panels = page.locator('header .ag-hang-panel:visible')
    await expect(account).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await account.click()
    await expect(accountPanel).toBeVisible()
    await cash.hover()
    await expect(panels).toHaveCount(1)
    await expect(accountPanel).toBeVisible()
    await cash.click()
    await expect(accountPanel).toHaveCount(0)
    await checkReadings(page.locator('#header-cash-panel dd'))
    await page.locator('#header-cash-panel a').focus()
    await page.keyboard.press('Escape')
    await expect(cash).toBeFocused()
    await expect(panels).toHaveCount(0)

    // The rate, like the language, is one of the rooms of the account panel at every width, and unfolds inside it.
    await account.click()
    const currency = page.locator('#header-account-panel [data-testid="currency-trigger"]')
    const rates = page.getByTestId('account-rate')
    if (phone) await currency.click()
    else {
      await currency.hover()
      await expect(rates).toBeVisible()
      await currency.click() // a press keeps what the pointer opened
    }
    await checkReadings(rates.locator('dd'))
    await expect(page.locator('[aria-modal="true"]')).toHaveCount(0)
    await currency.click()
    await expect(rates).toHaveCount(0)
    await expect(accountPanel).toBeVisible()
    // One bell on the screen: in the header, or on phones in this panel.
    await expect(page.locator('header .ag-announcement-trigger:visible, header [aria-label="' + (lang === 'zh' ? '公告' : 'Announcements') + '"]:visible')).toHaveCount(1)
    if (!phone) {
      await page.keyboard.press('Escape')
      await expect(account).toBeFocused()
    }

    const bell = page.getByRole('button', { name: lang === 'zh' ? '公告' : 'Announcements', exact: true })
    await bell.click()
    const item = page.locator('button.notice-entry')
    await item.press('Enter')
    const dialogs = page.locator('[aria-modal="true"]')
    await expect(dialogs).toHaveCount(2)
    await expect(dialogs.last()).toHaveAccessibleName(title)
    await page.keyboard.press('Escape')
    await expect(dialogs).toHaveCount(1)
    await expect(item).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialogs).toHaveCount(0)
    await expect(bell).toBeFocused()
    if (phone) {
      await page.keyboard.press('Escape')
      await expect(account).toBeFocused()
      await expect(panels).toHaveCount(0)
    }
  })
}
