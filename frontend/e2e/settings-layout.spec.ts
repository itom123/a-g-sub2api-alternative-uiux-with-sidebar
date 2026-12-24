import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

for (const lang of ['zh', 'en'] as const) {
  test(`settings tabs preserve edits and reveal all quota and payment controls · ${lang}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    if (phone) await page.setViewportSize({ width: 320, height: 780 })
    await prepare(page, lang === 'zh' ? 'light' : 'dark', true, 'admin', lang)
    await page.goto('/admin/settings', { waitUntil: 'domcontentloaded' })
    const general = page.locator('#settings-tab-general')
    const users = page.locator('#settings-tab-users')
    const payment = page.locator('#settings-tab-payment')
    const panel = page.locator('#settings-panel')
    const daily = panel.locator('[data-platform="anthropic"] [data-period="daily"]')
    await expect(general).toHaveAttribute('aria-selected', 'true')
    await expect(daily).toHaveCount(0)
    await general.press('ArrowDown')
    const next = page.locator(phone ? '#settings-tab-security' : '#settings-tab-agreement')
    await expect(next).toBeFocused()
    await expect(next).toHaveAttribute('aria-selected', 'true')
    await next.press('End')
    await expect(page.locator('#settings-tab-backup')).toBeFocused()
    await page.keyboard.press('Home')
    await expect(general).toBeFocused()

    await users.click()
    await expect(panel).toHaveAttribute('aria-labelledby', 'settings-tab-users')
    const defaultDaily = daily.first()
    await expect(defaultDaily).toHaveAccessibleName(/Anthropic.*(Daily|日限额)/)
    await expect(defaultDaily).toHaveAttribute('placeholder', lang === 'zh' ? '不限' : 'Unlimited')
    await defaultDaily.fill('0')
    await expect(defaultDaily).toHaveValue('0')
    await defaultDaily.fill('125')
    const source = panel.locator('[data-testid^="auth-source-"][data-testid$="-enabled"]').first()
    if ((await source.getAttribute('aria-checked')) !== 'true') await source.click()
    const overrideDaily = daily.nth(1)
    await expect(overrideDaily).toHaveAttribute('placeholder', lang === 'zh' ? '继承默认值' : 'Inherit')
    // A source without limits of its own keeps the fourteen platforms behind their name; the keyboard opens them.
    const fold = panel.locator('[data-testid^="auth-source-"][data-testid$="-quotas"] [data-fold]').first()
    await expect(fold).toHaveAccessibleName(/.+/)
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(overrideDaily).toBeHidden()
    await fold.press('Enter')
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await overrideDaily.fill('0')
    await expect(overrideDaily).toHaveValue('0')
    await overrideDaily.clear()
    await expect(overrideDaily).toHaveValue('')
    await page.evaluate(() => document.fonts.ready)
    const quotas = panel.locator('.platform-quotas:visible')
    expect(await quotas.count()).toBeGreaterThan(1)
    expect(await quotas.evaluateAll(tables => tables.every(el =>
      el.scrollWidth <= el.clientWidth + 1 &&
      [...el.querySelectorAll('input')].every(input => {
        const rect = input.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.width >= 110 && !!input.getAttribute('aria-label')
      })
    ))).toBe(true)

    await payment.click()
    const cancel = panel.locator('[id$="-cancel-rate"]')
    const fields = panel.locator('.cancel-rate-fields')
    const controls = fields.locator('input,button.select-trigger')
    await expect(controls).toHaveCount(4)
    for (const control of await controls.all()) {
      await expect(control).toBeDisabled()
      await expect(control).toHaveAccessibleName(/.+/)
    }
    await cancel.press('Space')
    await expect(cancel).toHaveAttribute('aria-checked', 'true')
    for (const control of await controls.all()) await expect(control).toBeEnabled()
    const mode = fields.locator('[id$="-cancel-mode"]')
    await mode.press('Enter')
    await expect(mode).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(mode).toBeFocused()
    await expect(mode).toHaveAttribute('aria-expanded', 'false')
    expect(await fields.locator('.select-value').evaluateAll(labels =>
      labels.length === 2 && labels.every(label => label.scrollWidth <= label.clientWidth + 1)
    )).toBe(true)
    await cancel.click()
    await expect(mode).toBeDisabled()

    await users.click()
    await expect(defaultDaily).toHaveValue('125')
    await expect(overrideDaily).toHaveValue('')
    await defaultDaily.clear()
    await expect(defaultDaily).toHaveValue('')
  })
}

for (const lang of ['zh', 'en'] as const) {
  test(`backup records, the setup guide and split downloads fit the settings panel · ${lang}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1600, height: phone ? 800 : 1050 })
    await prepare(page, lang === 'en' ? 'light' : 'dark', true, 'admin', lang)
    const id = '35a33602-f878-4422-9784-e967e15058d7'
    const file = 'portal-monthly-2026-10-01T00-00-00-utc.sql.gz'
    const parts = [1, 2, 3].map(index => ({ index, size_bytes: 1048576, url: 'https://example.test/part-' + index }))
    const items = [{
      id, file_name: file, status: 'completed', size_bytes: 3145728, parts,
      triggered_by: 'scheduled', started_at: '2026-10-01T00:00:00Z'
    }]
    await page.route(url => url.pathname === '/api/v1/admin/backups', route =>
      route.fulfill({ json: { code: 0, data: { items } } }))
    await page.route(url => url.pathname === `/api/v1/admin/backups/${id}/download-url`, route =>
      route.fulfill({ json: { code: 0, data: { parts } } }))
    await page.goto('/admin/settings', { waitUntil: 'domcontentloaded' })
    await page.locator('#settings-tab-security').click()
    const editList = page.getByTestId('email-blacklist-edit')
    await expect(editList).toBeVisible()
    await editList.evaluate(el => el.scrollIntoView({ block: 'end' }))
    await expect.poll(() => editList.evaluate(el => {
      const button = el.getBoundingClientRect()
      const panel = document.getElementById('settings-panel')!.getBoundingClientRect()
      const save = document.querySelector('.settings-save-dock')!.getBoundingClientRect()
      return button.top >= panel.top && button.bottom <= panel.bottom + 1 &&
        panel.bottom <= save.top && save.bottom <= innerHeight + 1 &&
        el.contains(document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2))
    })).toBe(true)
    await page.locator('#settings-tab-gateway').click()
    await expect.poll(() => page.locator('#settings-panel').evaluate(el => el.scrollTop)).toBe(0)
    const privacy = page.locator('[id$="-error-requests"]')
    await expect(privacy).toHaveAccessibleName(/.+/)
    await expect(privacy).toHaveRole('switch')
    const state = await privacy.getAttribute('aria-checked')
    await page.locator('label[for$="-error-requests"]').click()
    await expect(privacy).toHaveAttribute('aria-checked', String(state !== 'true'))

    await page.locator('#settings-tab-backup').click()
    const container = page.locator('.backup-records')
    // Records are the shared list: rows on a desktop, record cards on a phone.
    const row = container.locator(phone ? '.data-card' : 'tbody tr[data-row-id]')
    await expect(row).toContainText(file)
    if (!phone) await expect(row.locator('td[data-column]')).toHaveCount(7)
    await page.evaluate(() => document.fonts.ready)
    expect(await container.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await row.evaluate(el => el.scrollIntoView({ block: 'center' }))
    expect(await page.evaluate(() => ({
      scroll: window.scrollY,
      overflow: Math.max(0, document.documentElement.scrollHeight - innerHeight)
    }))).toEqual({ scroll: 0, overflow: 0 })
    const dialog = page.getByRole('dialog')
    const guide = page.getByRole('button', { name: /Cloudflare R2/ })
    await guide.click()
    await expect(dialog).toHaveAccessibleName(/R2/)
    expect(await dialog.locator('.modal-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(guide).toBeFocused()

    const download = row.getByRole('button').first()
    await download.press('Enter')
    await expect(dialog.getByRole('link')).toHaveCount(3)
    await expect(dialog.getByRole('link').last()).toHaveAccessibleName(/3/)
    await expect(dialog.getByRole('link').last()).toHaveAttribute('href', parts[2].url)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(download).toBeFocused()
  })
}
