import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// The Christmas event ends by itself: delete this file with components/seasonal.
const DURING = new Date('2026-12-28T12:00:00+08:00')
async function prepareSnow(page: Page, theme: 'light' | 'dark', authenticated: boolean) {
  await prepare(page, theme, authenticated)
  await page.route('**/ChristmasSnow*', (route) => route.continue())
}
const paintedSnow = (page: Page) => page.locator('.ag-snow').evaluate((canvas: HTMLCanvasElement) => {
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
  return data.some((value, index) => index % 4 === 3 && value > 0)
})

for (const path of ['/home', '/login', '/keys']) {
  test(`snow lies on the paper and takes no pointer · ${path}`, async ({ page }) => {
    await page.clock.install({ time: DURING })
    await prepareSnow(page, 'light', path === '/keys')
    await page.goto(path)
    await expect(page.locator('.ag-mark .ag-hats:visible').first()).toBeVisible()
    await expect.poll(() => paintedSnow(page)).toBe(true)
    // Nothing between the snow and the page may paint paper over it.
    const covers = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body, body *')].filter((element) => {
      const box = element.getBoundingClientRect()
      return box.width >= innerWidth * 0.98 && box.height >= innerHeight * 0.98 && getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)'
    }).map((element) => element.className || element.tagName))
    expect(covers).toEqual([])
    await expect(page.locator('.ag-snow')).toHaveCSS('pointer-events', 'none')
  })
}

test('reduced motion keeps the hats and draws no snow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install({ time: DURING })
  await prepareSnow(page, 'light', false)
  await page.goto('/login')
  await expect(page.locator('.ag-hats').first()).toBeVisible()
  await expect(page.locator('.ag-snow')).toBeAttached()
  await page.waitForTimeout(400)
  expect(await paintedSnow(page)).toBe(false)
})

test('the event ends in an open tab, and a new visit loads none of it', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:59:50+08:00') })
  await prepareSnow(page, 'light', false)
  await page.goto('/login')
  await expect(page.locator('.ag-snow')).toBeAttached()
  await page.clock.fastForward(15_000)
  await expect(page.locator('.ag-snow')).toHaveCount(0)
  await expect(page.locator('.ag-hats')).toHaveCount(0)
  const loaded: string[] = []
  page.on('request', (request) => { if (request.url().includes('ChristmasSnow')) loaded.push(request.url()) })
  await page.reload()
  await expect(page.locator('.ag-mark').first()).toBeVisible()
  await expect(page.locator('.ag-snow')).toHaveCount(0)
  expect(loaded).toEqual([])
})
