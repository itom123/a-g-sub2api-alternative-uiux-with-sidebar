import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

for (const code of ['NL', 'US'] as const) {
  test(`sidebar shows only ${code}, SG and JP for the active route`, async ({ page }, info) => {
    await prepare(page, code === 'NL' ? 'light' : 'dark', true, 'user', 'en')
    await page.route('**/api/v1/user/api-status*', route => route.fulfill({
      json: {
        code: 0,
        data: {
          checked_at: Math.floor(Date.now() / 1000),
          checks: { JP: '-'.repeat(60), SG: '1'.repeat(59) + '0', [code]: '1'.repeat(60) },
        },
      },
    }))
    await page.goto('/dashboard')
    if (info.project.name === 'phone') await page.locator('.ag-sidebar-toggle').click()
    const panel = page.locator('#app-sidebar .ag-api-status')
    await expect(panel.locator('tbody th')).toHaveText([code, 'SG', 'JP'])
    await expect(panel.locator('tbody td:last-child')).toHaveText(['Pass', 'Fail', 'N/A'])
    await expect(panel.locator('tbody tr').first()).toContainText('60/60')
    await panel.locator('summary').press('Enter')
    await expect(panel.locator('table')).toBeHidden()
    await panel.locator('summary').press('Space')
    await expect(panel.locator('table')).toBeVisible()
  })
}
