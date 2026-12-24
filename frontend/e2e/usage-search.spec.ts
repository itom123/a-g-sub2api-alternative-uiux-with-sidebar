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
    const options = page.locator('.admin-search-options button[role="option"]')
    // The conditions wait behind one control at every width.
    await expect(user).toBeHidden()
    if (phone) await toggle.tap()
    else await toggle.click()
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

    for (const width of [320, 390, 639, 640, 1200, 1440]) {
      await page.setViewportSize({ ...wide, width })
      await expect(toggle.locator('.ag-phone-filters-count')).toContainText('3')
      await toggle.click()
      await expect(user).toBeHidden()
      await expect(toggle.locator('.ag-phone-filters-count')).toContainText('3')
      await toggle.click()
      await expect(user).toBeVisible()
      await expect(key).toHaveValue('Project 7')
      await expect(user).toHaveValue(email)
      await expect.poll(() => form.locator('.usage-filters').evaluate(el => {
        const controls = [...el.querySelectorAll<HTMLElement>('.select-value')]
        return controls.length > 0 && controls.every(label => label.scrollWidth <= label.clientWidth + 1)
          && el.scrollWidth <= el.clientWidth + 1
      })).toBe(true)
      // Ten conditions: four to a row and the last two as halves, pairs, or one by one; the way back closes them with a row
      // of its own, on the axis where it does not take the whole of it (no bar from wall to wall on a page). The longer
      // English words go over to pairs, and to one by one, sooner.
      const [four, pairs] = locale === 'zh' ? [1024, 375] : [1280, 640]
      await expect.poll(() => form.locator('.usage-filters').evaluate(el => {
        const box = el.getBoundingClientRect()
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0
        const rows = new Map<number, DOMRect[]>()
        for (const room of el.children) {
          const rect = room.getBoundingClientRect()
          rows.set(Math.round(rect.top), [...(rows.get(Math.round(rect.top)) ?? []), rect])
        }
        const even = [...rows.values()].every(row => box.width - row.reduce((sum, rect) => sum + rect.width, 0) - gap * (row.length - 1) <= 1
          || (row.length === 1 && Math.abs((row[0].left + row[0].right) / 2 - (box.left + box.right) / 2) <= 1))
        return { rows: rows.size, even }
      })).toEqual({ rows: width >= four ? 4 : width >= pairs ? 6 : 11, even: true })
    }
    if (phone) await page.setViewportSize(small)
    await page.locator('#usage-tab-usage').click()
    await page.locator('[data-testid="usage-tools"] [data-tone="crit"]').click()
    const dialog = page.locator('[role="dialog"]:has(.ag-form)').last()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('phone-filters-toggle')).toHaveCount(0)
    await expect(dialog.locator('[id$="-user-keyword"]')).toHaveValue('#42')
    await expect(dialog.locator('[id$="-api-key-keyword"]')).toHaveValue('#7')
    await expect(dialog.locator('[id$="-account-keyword"]')).toHaveValue('#3')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await form.locator('.admin-search-field .admin-search-clear').first().click()
    await expect(user).toHaveValue('')
    await expect(key).toHaveValue('')
    await expect(account).toHaveValue('Smith')
    await key.click()
    await expect(options).toHaveCount(1)
    expect(keys.at(-1)).toBeNull()
    await key.press('Escape')
    await expect(options).toHaveCount(0)
  })

  test('usage search keeps explicit user defaults · ' + locale, async ({ page }, info) => {
    test.setTimeout(90_000)
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1200, height: 820 })
    await prepare(page, locale === 'zh' ? 'light' : 'dark', true, 'user', locale, subscriptionFixtures)
    await gotoPortal(page, '/usage')
    const form = page.locator('main .usage-filter-form').first()
    const toggle = form.getByTestId('phone-filters-toggle')
    if (phone) await toggle.tap()
    else await toggle.click()
    const values = form.locator('.usage-filters .select-value')
    const defaults = locale === 'zh'
      ? ['全部密钥', '全部模型', '全部分组', '全部类型']
      : ['All API keys', 'All models', 'All groups', 'All types']
    for (const [index, label] of defaults.entries()) await expect(values.nth(index)).toHaveText(label)
    // Nothing to take back yet: the way back waits in the eighth room.
    const reset = form.getByRole('button', { name: locale === 'zh' ? '重置' : 'Reset', exact: true })
    await expect(reset).toBeDisabled()
    const type = form.locator('.usage-filters .select-trigger').nth(3)
    await type.click()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(values.nth(3)).not.toHaveText(defaults[3])
    await expect(toggle.locator('.ag-phone-filters-count')).toContainText('1')
    await reset.click()
    await expect(toggle.locator('.ag-phone-filters-count')).toHaveCount(0)
    await expect(reset).toBeDisabled()
    await expect(values.nth(3)).toHaveText(defaults[3])
    await expect.poll(() => values.evaluateAll(fields =>
      fields.every(field => field.scrollWidth <= field.clientWidth + 1)
    )).toBe(true)
  })
}
