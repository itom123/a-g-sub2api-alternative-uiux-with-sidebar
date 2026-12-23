import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

test('the sign-in texture keeps a small backing store during animation and resize', async ({ page }) => {
  await prepare(page, 'light', false)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/login')
  const canvas = page.locator('canvas.ag-auth-noise')
  await expect(canvas).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 1440, 2560]) {
    await page.setViewportSize({ width, height: width < 600 ? 720 : 1400 })
    await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) => {
      const ratio = Math.min(1, Math.sqrt(1024 * 1024 / (node.clientWidth * node.clientHeight)))
      return node.width === Math.floor(node.clientWidth * ratio)
        && node.height === Math.floor(node.clientHeight * ratio)
        && node.width * node.height <= 1024 * 1024
    })).toBe(true)
  }
})

test('the account dialog can load on demand, release its form and restore focus', async ({ page }) => {
  await prepare(page, 'light', true, 'admin')
  await page.goto('/admin/accounts')
  const trigger = page.locator('.btn-primary').filter({ hasText: /Add Account|Create Account/i }).first()
  const form = page.locator('#create-account-form')
  await expect(trigger).toBeVisible()
  await expect(form).toHaveCount(0)
  for (let pass = 0; pass < 2; pass++) {
    await trigger.focus()
    await trigger.press('Enter')
    await expect(form).toBeVisible()
    const name = form.locator('input').first()
    await expect(name).toHaveValue('')
    await name.fill('Sample')
    await name.press('Escape')
    await expect(form).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(page.locator('body')).not.toHaveClass(/modal-open/)
  }
})
