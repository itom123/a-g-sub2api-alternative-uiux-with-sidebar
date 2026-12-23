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
