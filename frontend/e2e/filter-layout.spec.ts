import { expect, test } from '@playwright/test'
import { cutChoices, labelIssues } from './field-labels'
import { prepare } from './fixtures'
import { gotoPortal, waitForToolbarLayout } from './page-readiness'
import { rowActionRoutes } from './row-action-fixtures'

const pages = [
  { path: '/admin/accounts', filters: 5 },
  { path: '/admin/groups', filters: 3 },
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
        await waitForToolbarLayout(page)
        const compact = await page.evaluate(() => !matchMedia('(min-width: 640px)').matches)
        if (compact) {
          await expect(disclosure).toBeVisible()
          if (path === '/keys') {
            const sort = page.locator('.ag-card-sort select:visible')
            await expect(sort).toHaveCount(1)
            expect(await cutChoices(sort), 'Sort choices at ' + width + 'px').toEqual([])
          }
          if (await disclosure.getAttribute('aria-expanded') === 'false') await disclosure.click()
          if (path !== '/admin/orders') {
            const actions = toolbar.locator('.ag-record-tools')
            await expect(actions).toBeVisible()
            await expect.poll(() => actions.evaluate(group => {
              const buttons = [...group.querySelectorAll<HTMLButtonElement>('button.btn')].filter(el => el.offsetWidth)
              const primary = buttons.find(el => el.classList.contains('btn-primary'))
              const row = group.getBoundingClientRect()
              return !!primary?.innerText.trim() && buttons.length >= 3 && buttons.every(btn => {
                const r = btn.getBoundingClientRect()
                return Math.abs(r.y - row.y) <= 1 && r.left >= row.left - 1 && r.right <= row.right + 1
                  && btn.scrollWidth <= btn.clientWidth + 1 && r.height >= 38 && r.height < 48
              })
            }), { message: 'The primary label and the tool icons share one row' }).toBe(true)
          }
        } else {
          await expect(disclosure).toBeHidden()
        }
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
