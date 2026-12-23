import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('profile keeps keyboard focus through the setup steps · ' + locale, async ({ page }) => {
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'user', locale)
    await page.route(url => url.pathname === '/api/v1/user/totp/status', route => route.fulfill({
      json: { code: 0, data: { enabled: false, feature_enabled: true } }
    }))
    await page.route(url => url.pathname === '/api/v1/user/totp/verification-method', route => route.fulfill({
      json: { code: 0, data: { method: 'password' } }
    }))
    await page.route(url => url.pathname === '/api/v1/user/totp/setup', route => route.fulfill({
      json: { code: 0, data: { qr_code_url: 'https://example.invalid/demo', secret: 'EXAMPLE', setup_token: 'fixture' } }
    }))
    await gotoPortal(page, '/profile')
    const trigger = page.getByRole('button', { name: /^Enable$|^启用$/ })
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog')
    const password = dialog.locator('input[type=password]')
    await expect(password).toBeFocused()
    await password.fill('fixture')
    await password.press('Enter')
    await expect(dialog.locator('code')).toHaveText('EXAMPLE')
    await expect(dialog.getByRole('img')).toHaveAccessibleName(/QR|二维码/)
    await dialog.getByRole('button', { name: /^Next$|^下一步$/ }).press('Enter')
    const digits = dialog.locator('input[maxlength="1"]')
    await expect(digits.first()).toBeFocused()
    await page.keyboard.type('456')
    await expect(digits.nth(3)).toBeFocused()
    await dialog.getByRole('button', { name: /^Back$|^返回$/ }).press('Enter')
    await expect(dialog.getByText(/Scan the QR|扫描下方二维码/)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('passkey actions name the selected device and only submit the confirmed change · ' + locale, async ({ page }) => {
    const device = 'North-Region-Account-Operations-Example-Device'
    await prepare(page, locale === 'en' ? 'dark' : 'light', true, 'user', locale, [], {}, { passkey_enabled: true })
    const changes: string[] = []
    await page.route(url => url.pathname === '/api/v1/user/passkeys', route => route.fulfill({
      json: { code: 0, data: [{ id: 7, name: device, created_at: '2026-01-20T02:42:00Z', backup: true }] }
    }))
    await page.route(url => url.pathname === '/api/v1/user/passkeys/7', route => {
      const request = route.request()
      changes.push(request.method() + ' ' + JSON.stringify(request.postDataJSON()))
      return route.fulfill({ json: { code: 0, data: {} } })
    })
    await gotoPortal(page, '/profile')
    const edit = page.getByRole('button', { name: /Edit passkey|编辑 Passkey/ })
    await expect(edit).toHaveAccessibleName(new RegExp(device))
    await edit.press('Enter')
    const dialog = page.getByRole('dialog')
    const name = dialog.locator('input')
    await expect(name).toHaveValue(device)
    await expect(name).toBeFocused()
    await name.fill('    ')
    await expect(dialog.locator('button[type=submit]')).toBeDisabled()
    await name.fill(' Desk 42 ')
    await name.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(edit).toHaveAccessibleName(/Desk 42/)
    await expect(edit).toBeFocused()
    const remove = page.getByRole('button', { name: /Delete passkey|删除 Passkey/ })
    await expect(remove).toHaveAccessibleName(/Desk 42/)
    await remove.press('Enter')
    const password = dialog.locator('input[type=password]')
    await expect(password).toHaveValue('')
    await expect(dialog.locator('button[type=submit]')).toBeDisabled()
    await password.fill('do not retain')
    await password.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(remove).toBeFocused()
    expect(changes).toEqual(['PATCH {"name":"Desk 42"}'])
    await remove.press('Enter')
    await expect(password).toHaveValue('')
    await password.fill('fixture value')
    await password.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(remove).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toMatch(/^(BUTTON|H2)$/)
    expect(changes).toEqual(['PATCH {"name":"Desk 42"}', 'DELETE {"password":"fixture value"}'])
  })
}
