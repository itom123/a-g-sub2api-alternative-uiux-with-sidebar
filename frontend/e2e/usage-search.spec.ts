import { expect, test } from '@playwright/test'
import { prepare, subscriptionFixtures } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['zh', 'en'] as const) {
  test('usage search keeps linked filters in scope · ' + locale, async ({ page }, info) => {
    test.setTimeout(90_000)
    const phone = info.project.name === 'phone'
    const small = { width: 320, height: 660 }
    const wide = { width: 1440, height: 900 }
    await page.setViewportSize(phone ? small : wide)
    await prepare(page, locale === 'zh' ? 'dark' : 'light', true, 'admin', locale, subscriptionFixtures)
    const email = 'long-name-for-billing-department@example.test'
    const keys: (string | null)[] = []
    const users = [{ id: 42, email, deleted: false }, { id: 17, email: 'old@example.test', deleted: true }]
    await page.route(url => url.pathname === '/api/v1/admin/usage/search-users',
      route => route.fulfill({ json: { code: 0, data: users } }))
    await page.route(url => url.pathname === '/api/v1/admin/usage/search-api-keys', route => {
      keys.push(new URL(route.request().url()).searchParams.get('user_id'))
      return route.fulfill({ json: { code: 0, data: [{ id: 7, name: 'Project 7' }] } })
    })
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
      json: { code: 0, data: { items: [{ id: 3, name: 'Smith' }], total: 1 } },
    }))
    await gotoPortal(page, '/admin/usage')
    const form = page.locator('main .usage-filter-form').first()
    const toggle = form.getByTestId('phone-filters-toggle')
    const user = form.locator('[id$="-user-keyword"]')
    const key = form.locator('[id$="-api-key-keyword"]')
    const account = form.locator('[id$="-account-keyword"]')
    const options = page.locator('.usage-suggestions button[role="option"]')
    if (phone) await toggle.tap()
    for (const input of [user, key, account]) {
      await expect(input).toHaveAccessibleName(/\S/)
      await expect(input).toHaveAttribute('aria-expanded', 'false')
    }
    await user.fill('billing')
    await expect(options).toHaveCount(2)
    await expect(options.first()).toContainText(email)
    await expect.poll(() => options.first().evaluate(el => {
      const rect = el.getBoundingClientRect()
      return el.scrollWidth <= el.clientWidth + 1 && rect.left >= 0 && rect.right <= innerWidth
    })).toBe(true)
    await user.press('ArrowUp')
    await expect(user).toHaveAttribute('aria-activedescendant', (await options.last().getAttribute('id'))!)
    await user.press('ArrowDown')
    await user.press('Enter')
    await expect(user).toHaveValue(email)
    await expect(options).toHaveCount(0)
    await user.fill('another')
    await user.press('Escape')
    await expect(user).toHaveValue(email)
    await expect(user).toBeFocused()
    await key.click()
    await expect(options).toHaveCount(1)
    expect(keys.at(-1)).toBe('42')
    if (phone) await options.first().tap()
    else await options.first().click()
    await expect(key).toHaveValue('Project 7')
    await account.fill('Sm')
    await expect(options.first()).toContainText('Smith')
    await account.press('ArrowDown')
    await account.press('Enter')
    await expect(account).toHaveValue('Smith')

    await page.setViewportSize({ width: 639, height: 800 })
    if (!phone) await toggle.click()
    await expect(toggle.locator('.ag-phone-filters-count')).toContainText('3')
    await toggle.click()
    await expect(user).toBeHidden()
    await expect(toggle.locator('.ag-phone-filters-count')).toContainText('3')
    for (const width of [640, 1200, 1440]) {
      await page.setViewportSize({ ...wide, width })
      await expect(user).toBeVisible()
      await expect(key).toHaveValue('Project 7')
      await expect(user).toHaveValue(email)
      await expect.poll(() => form.locator('.usage-fields').evaluate(el => {
        const controls = [...el.querySelectorAll<HTMLElement>('.select-value')]
        return controls.length > 0 && controls.every(label => label.scrollWidth <= label.clientWidth + 1)
          && el.scrollWidth <= el.clientWidth + 1
      })).toBe(true)
    }
    if (phone) await page.setViewportSize(small)
    await form.locator('.usage-filter-actions .btn-danger').click()
    const dialog = page.locator('[role="dialog"]:has(.usage-fields)').last()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('phone-filters-toggle')).toHaveCount(0)
    await expect(dialog.locator('[id$="-user-keyword"]')).toHaveValue('#42')
    await expect(dialog.locator('[id$="-api-key-keyword"]')).toHaveValue('#7')
    await expect(dialog.locator('[id$="-account-keyword"]')).toHaveValue('#3')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    if (phone) await toggle.click()
    await form.locator('.usage-filter-dropdown .usage-clear').first().click()
    await expect(user).toHaveValue('')
    await expect(key).toHaveValue('')
    await expect(account).toHaveValue('Smith')
    await key.click()
    await expect(options).toHaveCount(1)
    expect(keys.at(-1)).toBeNull()
    await key.press('Escape')
    await expect(options).toHaveCount(0)
  })
}
