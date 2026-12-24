import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test(`proxy format menu and password stay independent · ${locale}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1280, height: 850 })
    await prepare(page, phone ? 'dark' : 'light', true, 'admin', locale)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async (text: string) => { document.documentElement.dataset.testCopy = text }
      } })
    })
    const proxy = {
      id: 3, name: 'fixture-proxy', host: 'proxy.example.test', protocol: 'http', port: 8080,
      username: 'example', password: 'synthetic-only', status: 'active', account_count: 0,
    }
    await page.route(url => url.pathname === '/api/v1/admin/proxies', route =>
      route.fulfill({ json: { code: 0, data: { items: [proxy], page: 1, total: 1, pages: 1, page_size: 20 } } }))
    await gotoPortal(page, '/admin/proxies')
    const selected = page.getByRole('checkbox', { name: /fixture-proxy/ })
    await expect(selected).not.toBeChecked()
    const reveal = page.locator('main .ag-reveal-inline')
    await reveal.click()
    await expect(page.getByText(proxy.password, { exact: true })).toBeVisible()
    await reveal.click()
    await expect(page.getByText(proxy.password, { exact: true })).toHaveCount(0)
    await expect(selected).not.toBeChecked()
    const formats = page.getByRole('button', { name: /Choose copy format|选择复制格式/ })
    const menu = page.getByRole('menu', { name: /Choose copy format|选择复制格式/ })
    if (phone) await formats.tap()
    else await formats.press('ArrowDown')
    await expect(menu).toBeVisible()
    await expect(menu).not.toContainText(proxy.password)
    const items = menu.getByRole('menuitem')
    await expect(items).toHaveCount(3)
    if (!phone) {
      await expect(items.first()).toBeFocused()
      await page.keyboard.press('End')
      await expect(items.last()).toBeFocused()
    }
    const bounds = (await menu.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await page.keyboard.press('Escape')
    await expect(formats).toBeFocused()
    const copy = page.getByRole('button', { name: /Copy proxy URL|复制代理 URL/ })
    await copy.click()
    await expect(page.locator('html')).toHaveAttribute('data-test-copy', 'http://example:synthetic-only@proxy.example.test:8080')
    if (phone) await formats.tap()
    else await copy.click({ button: 'right' })
    await items.last().click()
    await expect(page.locator('html')).toHaveAttribute('data-test-copy', 'proxy.example.test:8080')
    await expect(menu).toHaveCount(0)
    await expect(selected).not.toBeChecked()
  })
}
