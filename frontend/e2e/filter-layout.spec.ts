import { expect, test } from '@playwright/test'
import { labelIssues } from './field-labels'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'
import { rowActionRoutes } from './row-action-fixtures'

const pages = [
  { path: '/admin/accounts', filters: 5 },
  { path: '/keys', filters: 2 },
  { path: '/admin/orders', filters: 3 },
] as const

for (const { path, filters } of pages) {
  for (const locale of ['en', 'zh'] as const) {
    test(`filter labels fit after resize and disclosure · ${path} · ${locale}`, async ({ page }, info) => {
      const phone = info.project.name === 'phone'
      const widths = phone ? [320, 360, 390, 414, 480, 639] : [640, 767, 768, 1023, 1024, 1280, 1440, 1536, 1920]
      await prepare(page, locale === 'en' ? 'light' : 'dark', true, path === '/keys' ? 'user' : 'admin', locale)
      await rowActionRoutes(page)
      await gotoPortal(page, path)
      const toolbar = page.locator('main [data-ag-toolbar]').filter({ has: page.locator('.select-value') }).first()
      const disclosure = toolbar.getByTestId('phone-filters-toggle')
      if (phone) {
        await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
        await disclosure.tap()
        await expect(disclosure).toHaveAttribute('aria-expanded', 'true')
      }
      const values = toolbar.locator('.select-value:visible')
      await expect(values).toHaveCount(filters)
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(() => values.evaluateAll((els, count) => {
          if (els.length !== count) return ['missing filters']
          return els.filter(el => {
            const box = el.getBoundingClientRect()
            return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth + 1
          }).map(el => el.textContent?.trim())
        }, filters), { message: `Visible filter text at ${width}px` }).toEqual([])
      }
      expect(await labelIssues(page.locator('main.ag-workspace'))).toEqual([])
      const first = toolbar.locator('.select-trigger').first()
      await first.focus()
      await first.press('Space')
      await expect(first).toHaveAttribute('aria-expanded', 'true')
      await page.keyboard.press('Escape')
      await expect(first).toBeFocused()
      if (phone) {
        await disclosure.tap()
        await expect(values).toHaveCount(0)
      }
    })
  }
}
