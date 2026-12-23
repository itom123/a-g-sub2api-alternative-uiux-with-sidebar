import { expect, test } from '@playwright/test'
import { prepare, subscriptionFixtures } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test(`subscription search separates recipients and history · ${locale}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1440, height: phone ? 680 : 920 })
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'admin', locale, subscriptionFixtures)
    const users = [
      { id: 42, email: 'operations-team-asia-pacific@example.test' },
      { id: 81, email: 'support@example.test' }
    ]
    await page.route(url => url.pathname === '/api/v1/admin/usage/search-users', route =>
      route.fulfill({ json: { code: 0, data: [{ id: 21, email: 'archive@example.test', deleted: true }] } }))
    await page.route(url => url.pathname === '/api/v1/admin/users', route =>
      route.fulfill({ json: { code: 0, data: { items: users, total: users.length } } }))
    await gotoPortal(page, '/admin/subscriptions')
    const history = page.locator('[data-filter-user-search] input')
    const options = page.locator('.admin-search-options button[role="option"]')
    await history.fill('archive')
    await expect(options).toHaveCount(1)
    await expect(options).toContainText('archive@example.test')
    await history.press('Escape')
    await expect(options).toHaveCount(0)
    await expect(history).toBeFocused()

    const assign = page.locator('main .ag-record-tools .btn-primary')
    await assign.click()
    const form = page.locator('#assign-subscription-form')
    const search = form.locator('[data-assign-user-search] input')
    await search.fill('example')
    await expect(options).toHaveCount(2)
    await expect(options.first()).toContainText(users[0].email)
    await expect.poll(() => options.first().evaluate(el => {
      const box = el.getBoundingClientRect()
      return el.scrollWidth <= el.clientWidth + 1 && box.left >= 0 && box.right <= innerWidth
    })).toBe(true)
    await search.press('Escape')
    await expect(search).toBeFocused()
    await expect(search).toHaveAttribute('aria-expanded', 'false')
    await expect(form).toBeVisible()

    await form.locator('input[type="checkbox"]').first().check()
    await search.fill('example')
    if (phone) await options.first().tap()
    else await options.first().click()
    const batch = form.locator('[data-test="assign-users"]')
    await expect(batch).toContainText(users[0].email)
    await expect(search).toHaveValue('')
    await search.fill('example')
    await expect(options.first()).toBeDisabled()
    await search.press('ArrowDown')
    await expect(search).toHaveAttribute('aria-activedescendant', (await options.last().getAttribute('id'))!)
    await search.press('Enter')
    await expect(batch.locator('li')).toHaveCount(2)
    await expect(batch).toContainText(users[1].email)
    await search.press('Escape')
    await expect(form).toBeHidden()
    await expect(assign).toBeFocused()
  })
}
