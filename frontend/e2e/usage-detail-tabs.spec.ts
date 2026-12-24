import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('the usage and error tabs fit the enabled user view in ' + locale, async ({ page }, info) => {
    const zh = locale === 'zh'
    await prepare(page, zh ? 'dark' : 'light', true, 'user', locale, [], {}, { allow_user_view_error_requests: true })
    let requests = 0
    await page.route(url => url.pathname === '/api/v1/usage/errors', route => {
      requests++
      return route.fulfill({ json: { code: 0, data: { items: [], total: 0, page: 1, page_size: 20, pages: 0 } } })
    })
    await gotoPortal(page, '/usage')
    const tabs = page.locator('[id^="usage-tab-"]')
    await expect(tabs).toHaveCount(3)
    await expect(tabs.first()).toHaveAccessibleName(zh ? '用量明细' : 'Usage')
    await expect(tabs.last()).toHaveAccessibleName(zh ? '错误请求' : 'Errors')
    expect(requests).toBe(0)
    await tabs.first().press('ArrowRight')
    await expect(tabs.nth(1)).toBeFocused()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    expect(requests).toBe(0)
    await tabs.nth(1).press('ArrowRight')
    await expect(tabs.last()).toBeFocused()
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => requests).toBe(1)
    for (const width of info.project.name === 'phone' ? [320, 390, 640] : [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(tabs.last()).toBeVisible()
      const sizes = await tabs.evaluateAll(async nodes => {
        await document.fonts.ready
        return nodes.map(node => {
          const label = document.createRange()
          label.selectNodeContents(node)
          const rect = node.getBoundingClientRect()
          const text = label.getBoundingClientRect()
          return node.scrollWidth <= node.clientWidth + 1 && text.left >= rect.left && text.right <= rect.right + 1
        })
      })
      expect(sizes, String(width)).toEqual([true, true, true])
    }
    await tabs.last().press('Home')
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.first()).toBeFocused()
    expect(requests).toBe(1)
  })
}
