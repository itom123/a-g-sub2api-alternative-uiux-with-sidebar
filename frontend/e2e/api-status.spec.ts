import { expect, test, type Page } from '@playwright/test'
import { keys, prepare } from './fixtures'

const slot = () => Math.floor(Date.now() / 300_000)
const hour = (last: 'pass' | 'part' | 'fail') => Array.from({ length: 12 }, (_, i) => {
  const state = i === 11 ? last : 'pass'
  return { at: (slot() - 11 + i) * 300, state, ...(state === 'fail' ? {} : { ms: 612 }) }
})
async function status(page: Page, code: 'NL' | 'US') {
  await page.route('**/api/v1/user/api-status*', (route) => route.fulfill({
    json: { code: 0, data: { checked_at: Math.floor(Date.now() / 1000), rounds: { JP: hour('fail'), SG: hour('part'), [code]: hour('pass') } } },
  }))
}

for (const code of ['NL', 'US'] as const) {
  test(`sidebar shows only ${code}, SG and JP, and how each round went`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await prepare(page, code === 'NL' ? 'light' : 'dark', true, 'user', 'en')
    await status(page, code)
    await page.goto('/dashboard')
    if (phone) await page.locator('.ag-sidebar-toggle').click()
    const panel = page.locator('#app-sidebar .ag-api-status')
    await expect(panel.locator('tbody th')).toHaveText([code, 'SG', 'JP'])
    await expect(panel.locator('tbody td:last-child')).toHaveText(['Pass', 'Partial', 'Fail'])
    expect(await panel.innerText()).not.toMatch(/\d{1,2}:\d{2}|\d+\/\d+/)

    const cell = panel.locator('tbody tr').nth(1).locator('.status-cell').last()
    await (phone ? cell.tap() : cell.hover())
    await expect(page.locator('.status-cell-panel')).toContainText('Unreachable for some networks')
    const head = panel.locator('.ag-api-head')
    await head.press('Enter')
    await expect(panel.locator('table')).toBeHidden()
    await head.press('Space')
    await expect(panel.locator('table')).toBeVisible()
  })
}

// The landing page of who is signed in is live (owner, 25 December 2026); a visitor sees none of it and asks for none of it.
test('the landing page is live for who is signed in', async ({ page }) => {
  await prepare(page, 'light', true, 'user', 'en')
  await status(page, 'NL')
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.locator('h1')).toHaveText('API partly disrupted')
  await expect(page.getByTestId('live-status').locator('h2')).toHaveText(['NLPass', 'SGPartial', 'JPFail'])
  const globe = page.getByTestId('network-globe')
  await expect(globe).toHaveCount(1)
  const picture = () => globe.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const first = await picture()
  await expect.poll(async () => (await picture()) === first).toBe(false)
  const room = page.locator('[data-entry=JP]')
  const height = (await room.boundingBox())!.height
  await expect(room.locator('p')).toHaveText('Unreachable')
  // One moment in all rooms, chosen in any of them.
  await page.locator('[data-entry=NL] .status-cell').first().click()
  await expect(room.locator('p')).toContainText('Reachable')
  expect((await room.boundingBox())!.height).toBe(height)
  expect(await page.locator('main').innerText()).not.toMatch(/\d+ (of|\/) \d+/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await expect(page.getByTestId('ip-check-run')).toHaveText('Check my IP')
  // The check of the own address works from here too, and says so beside its button when it cannot.
  await page.route('**/api/v1/ip-check', (route) => route.fulfill({ status: 429 }))
  await page.getByTestId('ip-check-run').click()
  await expect(page.getByRole('alert')).toBeInViewport()
  await expect(page.getByTestId('ip-check-run')).toBeInViewport()
  await expect(page.locator('h1')).toHaveText('API partly disrupted')
})
test('the landing page of a visitor asks nothing about the API', async ({ page }) => {
  let asked = 0
  await prepare(page, 'light', false)
  await page.route('**/api/v1/user/api-status*', (route) => { asked++; return route.fulfill({ status: 401 }) })
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.locator('h1')).toHaveText('IP check')
  await expect(page.getByTestId('live-status')).toHaveCount(0)
  expect(asked).toBe(0)
})

// The addresses stay in view at every width (owner, 25 December 2026).
for (const width of [1440, 1094, 820, 390]) {
  test(`the API addresses stand at the foot of the window at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    await prepare(page, 'light', true, 'user', 'en', [], {}, {
      api_base_url: 'https://api.example.org',
      custom_endpoints: ['one', 'two', 'three'].map((name) => ({ name, endpoint: `https://${name}.example.org`, description: '' })),
    })
    const many = Array.from({ length: 15 }, (_, i) => ({ ...keys[0], id: i + 1, name: `Key ${i + 1}` }))
    await page.route('**/api/v1/keys?*', (route) => route.fulfill({ json: { code: 0, data: { items: many, total: 15, page: 1, page_size: 1000, pages: 1 } } }))
    await page.goto('/keys', { waitUntil: 'networkidle' })
    const plate = page.locator('.ep')
    const room = page.locator('.ep-room[data-default]')
    for (const top of [0, 600, 1200]) {
      await page.evaluate((y) => scrollTo(0, y), top)
      await expect(room).toBeInViewport({ ratio: 1 })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await expect(plate).toHaveCount(1)
    if (width === 390) {
      // A press never moves its control: the default line and the chevron stay, the others open above them.
      const toggle = page.getByTestId('endpoints-toggle')
      const [before, line] = [await toggle.boundingBox(), await room.boundingBox()]
      await toggle.click()
      await expect(page.locator('.ep-room').last()).toBeInViewport({ ratio: 1 })
      expect(await toggle.boundingBox()).toEqual(before)
      expect(await room.boundingBox()).toEqual(line)
      await toggle.click()
    }
    // What is chosen stands on the plate, not under it.
    await page.locator('input[type=checkbox]:visible').nth(1).check({ force: true })
    const band = page.locator('.ag-selection-rooms')
    await expect(band).toBeVisible()
    const [low, high] = [await band.boundingBox(), await plate.boundingBox()]
    expect(low!.y + low!.height <= high!.y + 1 || low!.y >= high!.y + high!.height).toBe(true)
  })
}
