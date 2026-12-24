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
    await page.getByTestId('accounts-tools-toggle').click()
    await page.getByRole('menuitem', { name: /Edit all results|编辑全部结果/ }).click()
    const form = page.locator('#bulk-edit-account-form')
    await expect(form).toBeVisible()
    await form.getByTestId('bulk-advanced').locator('[data-fold]').click()
    for (const [field, control] of [
      ['openai-passthrough', '#bulk-edit-openai-passthrough-toggle'],
      ['openai-ws-mode', '#bulk-edit-openai-ws-mode [aria-haspopup="listbox"]']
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
      if (field === 'openai-ws-mode') {
        const label = await form.locator('#bulk-edit-openai-ws-mode-label').innerText()
        expect(label.trim()).not.toBe('')
        await expect(child).toHaveAttribute('aria-labelledby', /^bulk-edit-openai-ws-mode-label /)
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
    // The state stands first, as in one account's dialog; its two choices are drawn only while it will be written.
    const enable = form.locator('#bulk-edit-status-enabled')
    const choices = form.locator('#bulk-edit-status button')
    await expect(enable).toHaveAccessibleName(/^(Status|状态)$/)
    await expect(choices).toHaveCount(0)
    await enable.press('Space')
    await expect(form.locator('#bulk-edit-status')).toHaveAccessibleName(/^(Status|状态)$/)
    await expect(choices).toHaveCount(2)
    await enable.press('Tab')
    await expect(choices.first()).toBeFocused()
    await expect(choices.first()).toHaveAttribute('aria-pressed', 'true')
    await choices.last().press('Enter')
    await expect(choices.last()).toHaveAttribute('aria-pressed', 'true')
    await enable.press('Space')
    await expect(choices).toHaveCount(0)
  })
}
