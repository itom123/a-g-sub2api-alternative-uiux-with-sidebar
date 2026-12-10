import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

const ok = (data: unknown) => ({ json: { code: 0, data } })
const accounts = [1, 2].map(id => ({
  id, name: `Mobile fixture ${id}`, email: `fixture${id}@example.invalid`,
  platform: 'openai', type: 'oauth', status: 'active', schedulable: true,
  concurrency: 10, current_concurrency: 0, priority: 1, rate_multiplier: 1,
  credentials: {}, extra: {}, groups: [], group_ids: [],
  created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z',
}))

async function accountRoutes(page: Page) {
  await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill(ok({ items: accounts, total: 2, page: 1, page_size: 20, pages: 1 })))
  await page.route(/\/api\/v1\/admin\/accounts\/\d+$/, route => route.fulfill(ok(accounts[0])))
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const theme of ['light', 'dark'] as const) {
  for (const locale of ['en', 'zh'] as const) {
    for (const width of [320, 390, 768, 1024, 1440]) {
      test(`${theme} ${locale} mobile regression at ${width}px`, async ({ page }, info) => {
        test.skip(info.project.name === 'phone' && width !== 390, 'Desktop project covers the full width matrix.')
        await page.setViewportSize({ width, height: 860 })
        await prepare(page, theme, true, 'admin', locale)
        await accountRoutes(page)
        await page.goto('/admin/accounts', { waitUntil: 'networkidle' })
        const row = page.locator(width < 1024 ? '.ag-account-table .data-card' : '.ag-account-table tbody tr').first()
        await expect(row).toContainText('Mobile fixture 1')
        await row.locator('input[type="checkbox"]').check()
        await noOverflow(page)
        // Every action remains inside the page with a complete, single-line label.
        const bulkButtons = page.locator('.ag-account-bulk-actions button.btn')
        await expect(bulkButtons).toHaveCount(8)
        for (const button of await bulkButtons.all()) {
          const bounds = await button.boundingBox()
          expect(bounds!.x).toBeGreaterThanOrEqual(0)
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
          expect(await button.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
        }
        await page.locator('.ag-account-bulk-actions').evaluate(el => el.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: info.outputPath('bulk-actions.png') })
        const trigger = row.locator('[aria-haspopup="menu"]')
        await trigger.scrollIntoViewIfNeeded()
        // The page dismisses row menus on scroll; let the scroll event finish before opening it.
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        await trigger.click()
        const menu = page.locator('.action-menu-content')
        await expect(menu).toBeVisible()
        const surface = await menu.evaluate(el => {
          const style = getComputedStyle(el)
          const rect = el.getBoundingClientRect()
          return { background: style.backgroundColor, border: style.borderTopWidth, textAlign: getComputedStyle(el.querySelector('button')!).textAlign, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
        })
        expect(surface.background).toBe(theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)')
        expect(surface.border).toBe('1px')
        expect(surface.textAlign).toBe('left')
        expect(surface.left).toBeGreaterThanOrEqual(8)
        expect(surface.right).toBeLessThanOrEqual(width - 8)
        expect(surface.top).toBeGreaterThanOrEqual(8)
        expect(surface.bottom).toBeLessThanOrEqual(852)
        await page.screenshot({ path: info.outputPath('account-menu.png') })
        await page.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)

        await page.route(url => ['/api/v1/admin/dashboard/models', '/api/v1/admin/dashboard/groups'].includes(url.pathname), route => route.fulfill(ok({ models: [], groups: [] })))
        await page.goto('/admin/usage', { waitUntil: 'networkidle' })
        const empty = page.locator('.ag-nodata[data-shape="plot"]').first()
        await expect(empty).toBeVisible()
        if (locale === 'en') {
          const title = empty.locator('h3')
          const titleHeight = await title.evaluate(el => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }))
          expect(titleHeight.height).toBeLessThanOrEqual(titleHeight.line + 1)
        }
        // Scrolling a card into view must clear the actual two-row sticky header.
        const card = empty.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " card ")][1]')
        await card.evaluate(el => el.scrollIntoView({ block: 'start' }))
        const cardTop = (await card.boundingBox())!.y
        const header = (await page.locator('.ag-app-header').boundingBox())!
        expect(cardTop).toBeGreaterThanOrEqual(header.y + header.height)
        for (const heading of await page.locator('.card > div:first-child > h3').all()) {
          const size = await heading.evaluate(el => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }))
          expect(size.height).toBeLessThanOrEqual(size.line * (width === 320 ? 2 : 1) + 1)
        }
        await noOverflow(page)
        await page.screenshot({ path: info.outputPath('usage-empty.png') })
      })
    }
  }
}
