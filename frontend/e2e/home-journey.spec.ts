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
  const earth = document.querySelector<HTMLCanvasElement>('[data-testid="network-globe"]')!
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
  // On a phone the page has scrolled as well. Going back up is only that; at the top the same movement stops the earth.
  if (await page.evaluate(() => window.scrollY > 0)) {
    await page.mouse.wheel(0, -200)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await page.waitForTimeout(500)
    await expect(pause).toHaveAttribute('aria-label', 'Pause the animation')
  }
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

// The earth from the graphics card (owner, 26 December 2026: "full incognito"). Drawn here in every state by the calculated card, so a
// program that does not compile is found before a reader finds it.
test('draws the new earth, calm and in a strike, and asks nobody but this site', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => { if (/^https?:/.test(request.url())) asked.push(request.url()) })
  await open(page)
  const seen = await page.evaluate(async () => {
    const from = (path: string) => import(/* @vite-ignore */ path)
    const [{ createEarth }, { sunAt, place }] = await Promise.all([from('/src/components/home/earth/index.ts'), from('/src/components/home/earth/sun.ts')])
    const canvas = document.createElement('canvas')
    const earth = createEarth(canvas, { anyway: true })
    if (!earth) return { none: true }
    earth.paint({ ink: '#000000', paper: '#ffffff', line: '#017469', warm: '#f9a03f', hot: '#e84a5f', cool: '#6a4c93', lamp: '#f9a03f', font: 'monospace' })
    earth.resize(400, 320, 280, 1)
    const until = performance.now() + 25000
    while (!earth.ready() && !earth.failed() && performance.now() < until) await new Promise((done) => setTimeout(done, 30))
    if (earth.failed() || performance.now() >= until) return { failed: earth.failed(), late: true }
    const small = document.createElement('canvas')
    small.width = 400; small.height = 320
    const context = small.getContext('2d', { willReadFrequently: true })!
    // How many dots of the picture have a colour that is neither ink nor paper, and how many are drawn at all.
    const look = (more: object) => {
      earth.draw({ time: 3, turn: 0, tilt: 0.24, phase: 0, bands: [], shake: 0, sweep: 2, panes: [], sun: sunAt(1766750400), waves: [], strikes: [], alive: 1, ...more })
      context.clearRect(0, 0, 400, 320)
      context.drawImage(canvas, 0, 0)
      const { data } = context.getImageData(0, 0, 400, 320)
      let [drawn, red] = [0, 0]
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 40) { drawn++; if (data[i]! > data[i + 1]! + 60) red++ }
      return { drawn, red }
    }
    const strike = (age: number) => [{ at: place(30, 40), stage: 3, age, life: 10, seed: 3 }]
    return { calm: look({}), plain: look({ alive: 0 }), signs: look({ phase: 2 }), slip: look({ phase: 1, bands: Array(14).fill(0.02) }), hit: look({ strikes: strike(0.8) }), rises: look({ strikes: strike(4) }), falls: look({ strikes: strike(-0.4) }) }
  }) as Record<string, { drawn: number; red: number }>
  for (const part of ['calm', 'plain', 'signs', 'slip', 'hit', 'rises', 'falls']) expect(seen[part]?.drawn, `${part}: ${JSON.stringify(seen)}`).toBeGreaterThan(1500)
  expect(seen.calm!.drawn).toBeGreaterThan(seen.plain!.drawn)
  expect(seen.hit!.red).toBeGreaterThan(seen.calm!.red + 100)
  const home = new URL(page.url()).origin
  expect(asked.filter((url) => new URL(url).origin !== home)).toEqual([])
  // The pictures of the recorded sky and of the signs are files of this site.
  for (const file of ['sky', 'wind', 'matisse']) expect(asked.some((url) => new RegExp(`/${file}[^/]*\\.webp`).test(url)), file).toBe(true)
})
