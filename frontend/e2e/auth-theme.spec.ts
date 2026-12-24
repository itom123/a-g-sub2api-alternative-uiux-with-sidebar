import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

async function sampleTheme(page: Page) {
  return page.getByTestId('auth-layout').evaluate(root => {
    const terminal = root.querySelector<HTMLElement>('.ag-auth-terminal')!
    const canvas = terminal.querySelector('canvas')!
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, Math.min(160, canvas.width), Math.min(64, canvas.height)).data
    let darkest = 255
    let lightest = 0
    let alpha = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 10) continue
      alpha = Math.max(alpha, pixels[i + 3])
      darkest = Math.min(darkest, pixels[i])
      lightest = Math.max(lightest, pixels[i])
    }
    return {
      samePaper: getComputedStyle(root).backgroundColor === getComputedStyle(terminal).backgroundColor,
      fades: getComputedStyle(canvas).maskImage.includes('gradient'),
      visible: alpha > 0 && alpha < 45,
      ink: lightest < 16 ? 'black' : darkest > 240 ? 'white' : 'mixed',
    }
  })
}

for (const locale of ['zh', 'en'] as const) {
  test(`auth theme and password controls · ${locale}`, async ({ page }) => {
    await prepare(page, 'light', false, 'user', locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/login')
    const password = page.locator('#password')
    const toggle = page.locator('.ag-theme-toggle')
    await expect(password).toBeVisible()
    await expect.poll(() => sampleTheme(page)).toEqual({ samePaper: true, fades: true, visible: true, ink: 'black' })
    await toggle.press('Enter')
    await expect.poll(() => sampleTheme(page)).toEqual({ samePaper: true, fades: true, visible: true, ink: 'white' })
    await expect(page.locator('.ag-auth-log > li')).toHaveCount(3)
    await expect(page.locator('.ag-auth-caret')).toHaveCSS('animation-name', 'none')
    const reveal = page.locator('[aria-controls=password]')
    await expect(reveal).toHaveAccessibleName(locale === 'en' ? 'Show password' : '显示密码')
    await password.fill('Example only')
    await reveal.press('Space')
    await expect(password).toHaveAttribute('type', 'text')
    await expect(reveal).toHaveAccessibleName(locale === 'en' ? 'Hide password' : '隐藏密码')
    await reveal.click()
    await expect(password).toHaveAttribute('type', 'password')
    await expect(password).toHaveValue('Example only')
    await toggle.click()
    await expect.poll(() => sampleTheme(page)).toEqual({ samePaper: true, fades: true, visible: true, ink: 'black' })
  })
}

for (const locale of ['zh', 'en'] as const) {
  test(`email verification keeps a stable resend target · ${locale}`, async ({ page }) => {
    await prepare(page, 'light', false, 'user', locale)
    await page.addInitScript(() => {
      sessionStorage.setItem('register_data', JSON.stringify({
        email: 'reviewer@example.invalid', password: 'fixture-form-only'
      }))
    })
    let sends = 0
    await page.route('**/api/v1/auth/send-verify-code', route => route.fulfill({
      json: { code: 0, data: { countdown: sends++ ? 60 : 0 } }
    }))
    await page.goto('/email-verify')
    const resend = page.getByRole('button', { name: locale === 'en' ? 'Resend verification code' : '重新发送验证码' })
    await expect.poll(() => sends).toBe(1)
    await expect(resend).toBeEnabled()
    const height = await resend.evaluate(el => el.getBoundingClientRect().height)
    expect(height).toBeGreaterThanOrEqual(39)
    await resend.press('Enter')
    const countdown = page.getByRole('button', { name: locale === 'en' ? /Resend code in/ : /秒后可重新发送/ })
    await expect(countdown).toBeDisabled()
    expect(await countdown.evaluate(el => el.getBoundingClientRect().height)).toBe(height)
    expect(sends).toBe(2)
  })
}

for (const [width, height] of [[1440, 900], [1440, 789], [1280, 700], [390, 844]] as const) {
  test(`the sign-in sheet is whole at ${width}x${height} and its floor stays while a field is refused`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await prepare(page, 'light', false)
    await page.goto('/login')
    await expect(page.locator('#email')).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
    const submit = page.locator('.ag-floor button[type=submit]')
    const box = (await submit.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    // The first name stands as far from the line over it as the last word from the line under it.
    const air = await page.locator('.ag-auth-body').evaluate(room => {
      const line = (element: Element) => { const range = document.createRange(); range.selectNodeContents(element); const r = range.getBoundingClientRect(); const lead = parseFloat(getComputedStyle(element).lineHeight); const middle = (r.top + r.bottom) / 2; return [middle - lead / 2, middle + lead / 2] }
      const frame = room.getBoundingClientRect()
      return [line(room.querySelector('.input-label')!)[0] - frame.top, frame.bottom - line(room.querySelector('a.ag-auth-line')!)[1]]
    })
    expect(Math.abs(air[0] - air[1])).toBeLessThanOrEqual(1)
    // A phone's room holds one refusal; a second one opens 24px more.
    const refused = width < 768 ? 1 : 2
    await page.locator('#email').fill('a@b')
    await page.locator('#password').fill(refused === 2 ? '12' : 'long enough')
    await submit.click()
    await expect(page.locator('.input-error-text')).toHaveCount(refused)
    expect((await submit.boundingBox())!.y).toBe(box.y)
  })
}

test('the register floor stays in the window and no rule covers the next name', async ({ page }) => {
  await prepare(page, 'light', false)
  await page.goto('/register')
  await expect(page.locator('#password')).toBeEnabled()
  const box = (await page.locator('.ag-floor button[type=submit]').boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  await page.locator('#password').focus()
  const rule = (await page.locator('#password-rule').boundingBox())!
  const field = (await page.locator('#password').boundingBox())!
  expect(rule.y + rule.height).toBeLessThanOrEqual(field.y)
})
