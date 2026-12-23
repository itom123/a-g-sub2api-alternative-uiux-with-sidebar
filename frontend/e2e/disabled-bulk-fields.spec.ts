import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('bulk editing skips inactive fields and restores them when enabled · ' + locale, async ({ page }) => {
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'admin', locale)
    const account = { id: 1, name: 'Operations', platform: 'openai', type: 'oauth', status: 'active' }
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
      json: { code: 0, data: { items: [account], total: 1, page: 1, page_size: 20, pages: 1 } }
    }))
    await gotoPortal(page, '/admin/accounts')
    await page.getByRole('button', { name: /Edit all results|编辑全部结果/ }).click()
    const form = page.locator('#bulk-edit-account-form')
    await expect(form).toBeVisible()
    for (const [field, control] of [
      ['openai-passthrough', '#bulk-edit-openai-passthrough-toggle'],
      ['status', '#bulk-edit-status [aria-haspopup="listbox"]']
    ]) {
      const enable = form.locator('#bulk-edit-' + field + '-enabled')
      const child = form.locator(control)
      await expect(enable).not.toBeChecked()
      await expect(child).toBeVisible()
      await enable.press('Tab')
      await expect(child).not.toBeFocused()
      await enable.press('Space')
      await expect(enable).toBeChecked()
      await enable.press('Tab')
      await expect(child).toBeFocused()
      if (field === 'status') {
        const label = await form.locator('#bulk-edit-status-label').innerText()
        expect(label.trim()).not.toBe('')
        await expect(child).toHaveAttribute('aria-labelledby', /^bulk-edit-status-label /)
        await child.press('Enter')
        await expect(page.getByRole('listbox')).toHaveAccessibleName(label.trim())
        await page.keyboard.press('Escape')
        await expect(child).toBeFocused()
      }
      await child.press('Shift+Tab')
      await expect(enable).toBeFocused()
      await enable.press('Space')
      await expect(enable).not.toBeChecked()
      await enable.press('Tab')
      await expect(child).not.toBeFocused()
    }
  })
}
