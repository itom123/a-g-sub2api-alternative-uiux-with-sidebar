import { expect, test, type Locator } from '@playwright/test'
import { prepare, response, subscriptionFixtures } from './fixtures'
import { gotoPortal } from './page-readiness'

async function expectDetails(button: Locator, panel: Locator) {
  await expect(button).toHaveAccessibleName(/\S/)
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(panel).toBeVisible()
  const id = await panel.getAttribute('id')
  expect(id).toBeTruthy()
  await expect(button).toHaveAttribute('aria-describedby', id!)
  await expect(button).toHaveAttribute('aria-controls', id!)
  await expect.poll(() => panel.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.left >= 7 && rect.right <= innerWidth - 7 && rect.top >= 7 &&
      rect.bottom <= innerHeight - 7 && el.scrollWidth <= el.clientWidth + 1
  })).toBe(true)
}

for (const role of ['admin', 'user'] as const) {
  for (const locale of ['en', 'zh'] as const) {
    test(`usage details follow the selected reading · ${role} ${locale}`, async ({ page }, info) => {
      test.setTimeout(90_000)
      const phone = info.project.name === 'phone'
      await page.setViewportSize({ width: phone ? 320 : 1440, height: phone ? 640 : 900 })
      await prepare(page, locale === 'en' ? 'light' : 'dark', true, role, locale, subscriptionFixtures)
      const path = role === 'admin' ? '/admin/usage' : '/usage'
      const records = response('/usage') as { items: Record<string, unknown>[] }
      const items = records.items.slice(0, 2).map((row, index) => ({
        ...row,
        model: index ? 'small' : 'long-context-production',
        input_tokens: index ? 0 : 7899876543211234,
        output_tokens: index ? 0 : 123456,
        actual_cost: index ? 0 : 1234.56,
        inbound_endpoint: index ? null : '/v1/responses',
        user_id: 42,
        user: { id: 42, email: 'lan@example.test', username: 'lan' },
      }))
      await page.route(url => url.pathname === '/api/v1' + path, route => route.fulfill({
        json: { code: 0, data: { ...records, items, total: 2 } },
      }))
      await gotoPortal(page, path)
      if (role === 'admin') await page.locator('#usage-tab-usage').click()
      const tokens = page.locator('[data-breakdown="tokens"]').first()
      const cost = page.locator('[data-breakdown="cost"]').first()
      const panel = page.locator('.usage-breakdown[role="tooltip"]')
      await expect(tokens).toBeVisible()
      if (phone) {
        // The endpoint waits in the column menu; a row without one draws no empty line.
        await page.getByTestId('usage-column-settings').tap()
        await page.locator('.ag-floating-menu button').filter({ hasText: locale === 'zh' ? '端点' : 'Endpoint' }).first().tap()
        await page.keyboard.press('Escape')
        const rows = page.locator('.usage-log .data-card')
        for (const row of [rows.first(), rows.last()]) await row.getByRole('button', { name: locale === 'zh' ? '更多信息' : 'More information', exact: true }).tap()
        await expect(rows.first().locator('[data-field="endpoint"]')).toContainText('/v1/responses')
        await expect(rows.last().locator('[data-field="endpoint"]')).toHaveCount(0)
        await expect(rows.last().locator('[data-field="cost"]')).toContainText('0.000000')
        await expect(rows.last().locator('[data-field="tokens"]')).toContainText('0')
        expect(await rows.first().evaluate(row => [...row.querySelectorAll('.data-card-field, .data-card-value')]
          .every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true)
        await tokens.tap()
      } else {
        await tokens.hover()
      }
      await expectDetails(tokens, panel)
      await expect(panel).toContainText('7,899,876,543,211,234')
      if (phone) {
        await tokens.tap()
        await expect(panel).toHaveCount(0)
        await cost.tap()
      } else {
        await panel.hover()
        await expect(panel).toBeVisible()
        await cost.focus()
        await expectDetails(cost, panel)
        await page.keyboard.press('Enter')
      }
      await expectDetails(cost, panel)
      await expect(tokens).toHaveAttribute('aria-expanded', 'false')
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      if (!phone) await expect(cost).toBeFocused()
      await tokens.focus()
      await expectDetails(tokens, panel)
      await page.mouse.click(4, 4)
      await expect(panel).toHaveCount(0)
    })
  }
}
