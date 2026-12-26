import { test, expect, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// The journey of the public home (owner, 26 December 2026): it runs by itself, scrolling down hurries it, scrolling up stops it,
// and the bar above and the IP check never move. The picture needs a graphics card; here a calculated one stands in for it.
// The page itself is put together by the processor, as on a PC without a card: calculated as well, it takes seconds for a frame.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing'] } })

async function open(page: Page, size?: { width: number; height: number }) {
  if (size) await page.setViewportSize(size)
  await prepare(page, 'light', false)
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('journey-pause')).toBeVisible()
}
// Read from the earth itself: a screenshot of a dense phone takes a calculated graphics card some seconds.
const still = (page: Page) => expect.poll(() => page.evaluate(async () => {
  const earth = document.querySelector<HTMLCanvasElement>('.ag-ipcheck-globe')!
  const small = document.createElement('canvas')
  small.width = small.height = 160
  const context = small.getContext('2d', { willReadFrequently: true })!
  const picture = () => {
    context.clearRect(0, 0, 160, 160)
    context.drawImage(earth, (earth.width - earth.height) / 2, 0, earth.height, earth.height, 0, 0, 160, 160)
    return context.getImageData(0, 0, 160, 160).data.join()
  }
  const first = picture()
  await new Promise((done) => setTimeout(done, 300))
  return picture() === first
}), { timeout: 15000 })
const frame = (page: Page) => page.evaluate(() => ['.ag-landing-nav', '.ag-ipcheck-cmd', '[data-testid="ip-check-run"]', '[data-testid="ip-check"] h1'].map((selector) => {
  const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect()
  return [x, y, width, height].map(Math.round)
}))

test('runs by itself; the wheel hurries it and stops it; the page stands still', async ({ page }) => {
  await open(page)
  const pause = page.getByTestId('journey-pause')
  const before = await frame(page)
  await expect(pause).toHaveAttribute('aria-label', 'Pause the animation')
  await still(page).toBe(false)
  await page.mouse.move(180, 300)
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60) }
  await expect(pause).toHaveAttribute('aria-label', 'Pause the animation')
  await page.waitForTimeout(1500)
  // Some slogans further: the frame of the page has not moved.
  expect(await frame(page)).toEqual(before)
  await page.mouse.wheel(0, -200)
  await expect(pause).toHaveAttribute('aria-label', 'Play the animation')
  await still(page).toBe(true)
  await page.mouse.wheel(0, 200)
  await expect(pause).toHaveAttribute('aria-label', 'Pause the animation')
  await still(page).toBe(false)
  expect(await frame(page)).toEqual(before)
})

test('has two buttons that do the same', async ({ page }) => {
  await open(page, { width: 390, height: 844 })
  const [pause, faster] = [page.getByTestId('journey-pause'), page.getByTestId('journey-faster')]
  const [a, b] = [(await pause.boundingBox())!, (await faster.boundingBox())!]
  expect(Math.round(a.x + b.x + b.width)).toBe(390)
  expect(a.y).toBe(b.y)
  await pause.click()
  await still(page).toBe(true)
  await faster.click()
  await expect(pause).toHaveAttribute('aria-label', 'Pause the animation')
  await still(page).toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

test('waits for the reader who asks for less motion, and says its slogans to who does not see them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await expect(page.getByTestId('journey-pause')).toHaveAttribute('aria-label', 'Play the animation')
  await still(page).toBe(true)
  await expect(page.getByTestId('journey-words').locator('li')).toHaveCount(7)
  await expect(page.getByTestId('journey-stage')).toHaveAttribute('aria-hidden', 'true')
})

test('leaves when the check starts', async ({ page }) => {
  await open(page)
  await page.route('**/api/v1/ip-check', (route) => route.fulfill({ status: 429 }))
  await page.getByTestId('ip-check-run').click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByTestId('ip-check-run')).toBeEnabled()
})
