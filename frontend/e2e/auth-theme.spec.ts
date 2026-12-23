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
