import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('backup restore keeps the warning, hides the password and cancels on Escape · ' + locale, async ({ page }) => {
    await prepare(page, locale === 'en' ? 'dark' : 'light', true, 'admin', locale)
    const file = 'monthly-operations-2026-12-01-part-000001.sql.gz'
    const writes: string[] = []
    await page.route(url => url.pathname.startsWith('/api/v1/admin/backups'), route => {
      const request = route.request()
      if (request.method() !== 'GET') writes.push(request.method())
      const path = new URL(request.url()).pathname
      const data = path.endsWith('/backups') ? {
        items: [{
          id: 'demo', file_name: file, status: 'completed', triggered_by: 'manual',
          started_at: '2026-12-01T08:00:00Z', size_bytes: 100, backup_type: 'postgres'
        }]
      } : path.endsWith('/image-storage') ? { config: {}, secret_configured: false } : {}
      return route.fulfill({ json: { code: 0, data } })
    })
    await gotoPortal(page, '/admin/settings')
    await page.locator('#settings-tab-backup').click()
    const restore = page.getByRole('button', { name: /^Restore$|^恢复$/ })
    const dialog = page.getByRole('dialog')
    await restore.press('Enter')
    await expect(dialog).toContainText(/overwrite|覆盖/)
    await expect(dialog).toContainText(file)
    await expect(dialog.locator('input')).toHaveCount(0)
    await dialog.getByRole('button', { name: /^Next$|^下一步$/ }).press('Enter')
    const password = dialog.locator('input[type=password]')
    await expect(password).toBeFocused()
    await expect(password).toHaveAccessibleName(/password|密码/)
    await expect(dialog).toContainText(file)
    await expect(dialog.locator('.btn-danger')).toBeDisabled()
    await password.press('Enter')
    await expect(dialog).toBeVisible()
    await password.fill('discard this demo')
    await expect(dialog.locator('.btn-danger')).toBeEnabled()
    await password.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(restore).toBeFocused()
    expect(writes).toEqual([])
  })

  test('bulk HTTP codes keep warnings inside the editor and never submit it on Enter · ' + locale, async ({ page }) => {
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'admin', locale)
    const account = { id: 1, name: 'Operations', platform: 'openai', type: 'oauth', status: 'active' }
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
      json: { code: 0, data: { items: [account], total: 1, page: 1, page_size: 20, pages: 1 } }
    }))
    await gotoPortal(page, '/admin/accounts')
    await page.getByTestId('accounts-tools-toggle').click()
    await page.getByRole('menuitem', { name: /Edit all results|编辑全部结果/ }).click()
    await page.getByTestId('bulk-advanced').locator('[data-fold]').click()
    await page.locator('#bulk-edit-custom-error-codes-enabled').check()
    const picker = page.locator('#bulk-edit-custom-error-codes-body')
    const rate = picker.locator('.ag-choice').filter({ hasText: '429' })
    const options = picker.locator('.ag-choice')
    await options.first().press('End')
    await expect(options.last()).toBeFocused()
    await expect(picker.locator('.ag-choice[aria-pressed="true"]')).toHaveCount(0)
    await rate.press('Enter')
    const warning = page.getByRole('dialog', { name: /HTTP 429/ })
    await expect(warning).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(warning).toHaveCount(0)
    await expect(rate).toBeFocused()
    await expect(rate).toHaveAttribute('aria-pressed', 'false')
    const custom = picker.locator('input[type=number]')
    await custom.fill('418')
    await custom.press('Enter')
    await expect(picker.locator('[aria-live]')).toContainText('418')
    await custom.fill('529')
    await custom.press('Enter')
    await page.getByRole('dialog', { name: /HTTP 529/ }).locator('.btn-danger').click()
    await expect(custom).toHaveValue('')
    await expect(custom).toBeFocused()
    await expect(picker.locator('.ag-choice').filter({ hasText: '529' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })
}
