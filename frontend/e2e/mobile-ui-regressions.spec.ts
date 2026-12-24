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
  await page.route(url => /^\/api\/v1\/admin\/accounts\/\d+$/.test(url.pathname), route =>
    route.fulfill(ok(accounts.find(account => account.id === Number(new URL(route.request().url()).pathname.split('/').pop())))))
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const locale of ['en', 'zh'] as const) {
  test(`account actions and test previews return focus · ${locale}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    const mobile = info.project.name === 'phone'
    await page.setViewportSize({ width: mobile ? 320 : 1440, height: mobile ? 740 : 900 })
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'admin', locale)
    await accountRoutes(page)
    await page.route(url => url.pathname === '/api/v1/admin/accounts/1/models', route => route.fulfill(ok([{ id: 'test-model', display_name: 'Test model' }])))
    const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180"><rect width="360" height="180" fill="#999"/></svg>')
    const events = [
      { type: 'test_start', model: 'test-model' },
      { type: 'image', image_url: image, mime_type: 'image/svg+xml' },
      { type: 'test_complete', success: true },
    ]
    await page.route(url => url.pathname === '/api/v1/admin/accounts/1/test', route => route.fulfill({
      contentType: 'text/event-stream',
      body: events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
    }))
    await page.goto('/admin/accounts', { waitUntil: 'networkidle' })
    const trigger = page.getByTestId('row-actions').first().locator('[aria-haspopup="menu"]')
    await trigger.scrollIntoViewIfNeeded()
    await page.evaluate(() => new Promise<void>(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
    await trigger.press('Enter')
    const menu = page.locator('.ag-account-action-menu')
    const commands = menu.getByRole('menuitem')
    await expect(commands.first()).toBeFocused()
    await page.keyboard.press('End')
    await expect(commands.last()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(commands.first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.press('Enter')
    await commands.first().press('Enter')
    const testDialog = page.getByRole('dialog', { name: /Test account connection|测试账号连接/ })
    await expect(testDialog).toBeVisible()
    const start = testDialog.getByRole('button', { name: /Start test|开始测试/ })
    await expect(start).toBeEnabled()
    await start.click()
    await expect(testDialog.getByRole('button', { name: /Copy output|复制输出/ })).toBeVisible()
    const preview = testDialog.getByRole('button', { name: /Test image 1|测试图片 1/ })
    await preview.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(2)
    await noOverflow(page)
    await page.keyboard.press('Escape')
    await expect(preview).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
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
        // A list of ten columns and more needs a desktop's width; below it, a small laptop included, an account is a card.
        const row = page.locator(width < 1280 ? '.ag-account-table .data-card' : '.ag-account-table tbody tr').first()
        await expect(row).toContainText('Mobile fixture 1')
        await row.locator('input[type="checkbox"]').check()
        await noOverflow(page)
        // Every action remains inside the page with a complete, single-line label.
        const bulkButtons = page.locator('.ag-account-bulk-actions .ag-bulk-tools button.btn')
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
        // Models, groups and endpoints are lists now: without data they show ruled rows where a resting plot stood.
        const empty = page.locator('.card .ag-nodata').first()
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
        const headings = page.locator('.card > .ag-title-card > h3')
        await expect(headings.first()).toBeVisible()
        for (const heading of await headings.all()) {
          // The heading's box is the whole band of its title card, so its words are measured, not the box.
          const size = await heading.evaluate(el => {
            const words = document.createRange()
            words.selectNodeContents(el)
            return { height: words.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }
          })
          expect(size.height).toBeLessThanOrEqual(size.line * (width === 320 ? 2 : 1) + 1)
        }
        await noOverflow(page)
        await page.screenshot({ path: info.outputPath('usage-empty.png') })
      })
    }
  }
}
