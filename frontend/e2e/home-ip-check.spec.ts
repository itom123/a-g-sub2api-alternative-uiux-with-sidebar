import { test, expect, type Page } from '@playwright/test'
import { prepare as fixtures } from './fixtures'

const report = {
  ip: '203.0.113.24', version: 4, public: true, asn: 16509, as_name: 'AMAZON-02 - Amazon.com, Inc., US', prefix: '203.0.112.0/20',
  country: 'JP', registry: 'apnic', ptr: '', type: 'datacenter', score: 55, grade: 'C', verdict: 'caution', unverified: 0,
  checked_at: '2026-12-06T18:00:00Z',
  checks: [
    { id: 'tor', group: 'anonymity', state: 'clear', weight: 80 },
    { id: 'vpn', group: 'anonymity', state: 'clear', weight: 45 },
    { id: 'relay', group: 'anonymity', state: 'clear', weight: 25 },
    { id: 'datacenter', group: 'anonymity', state: 'hit', detail: '203.0.112.0/20', weight: 45 },
    { id: 'dnsbl:dronebl', group: 'lists', state: 'clear', detail: 'dnsbl.dronebl.org', weight: 15 },
  ],
}
const route = {
  location: { country: 'JP', city: 'Osaka', lat: 34.7, lon: 135.5, radius_km: 100 }, first_seen: '2017-05-03', abuse: 'abuse@example.net',
  checks: [{ id: 'rpki', group: 'route', state: 'clear', weight: 0 }, { id: 'origin', group: 'route', state: 'clear', weight: 0 }, { id: 'visibility', group: 'route', state: 'clear', detail: '324/325', weight: 0 }],
  paths: [['LON', 51.51, -0.13], ['NYC', 40.71, -74.01], ['PAO', 37.44, -122.14], ['TYO', 35.68, 139.77], ['SIN', 1.35, 103.82], ['SAO', -23.55, -46.63]]
    .map(([code, lat, lon]) => ({ code, lat, lon, hops: [{ asn: 2914, name: 'NTT-DATA-2914' }, { asn: 16509, name: 'AMAZON-02' }] })),
}

/** The shared fixtures, and after them (the last one wins) the answer of the route. */
async function prepare(page: Page, ...how: Parameters<typeof fixtures> extends [Page, ...infer Rest] ? Rest : never) {
  await fixtures(page, ...how)
  await page.route('**/api/v1/ip-check/route', (request) => request.fulfill({ json: { code: 0, data: route } }))
}

// A browser whose WebRTC gives away one documentation address: no test asks a real server.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.RTCPeerConnection = class {
      onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null = null
      createDataChannel() {}
      createOffer() { return Promise.resolve({}) }
      setLocalDescription() {
        this.onicecandidate?.({ candidate: { candidate: 'candidate:1 1 udp 1677729535 198.51.100.7 61000 typ srflx raddr 0.0.0.0 rport 0' } })
        this.onicecandidate?.({ candidate: null })
        return Promise.resolve()
      }
      close() {}
    } as unknown as typeof RTCPeerConnection
  })
})

for (const authenticated of [false, true]) {
  test(`the home page is the IP check and the way to the model plaza (${authenticated ? 'signed in' : 'visitor'})`, async ({ page }) => {
    await prepare(page, 'light', authenticated)
    const asked: Array<Record<string, string>> = []
    await page.route('**/api/v1/ip-check', (route) => {
      asked.push(route.request().headers())
      return route.fulfill({ json: { code: 0, data: report } })
    })
    await page.goto('/home', { waitUntil: 'networkidle' })

    const check = page.getByTestId('ip-check')
    await expect(check).toBeVisible()
    await expect(page.getByTestId('ip-check-promise')).toContainText('We do not collect your data')
    const text = await page.locator('body').innerText()
    expect(text).not.toMatch(/Pac-Man|pricing|Available channels|Docs|USD/i)
    // The earth, and for a visitor the stage of the journey behind it (home-journey.spec.ts). The game that once stood here had one, too.
    // Where a graphics card helps, the earth has a second sheet.
    expect(await page.locator('canvas:not([data-testid="network-earth"])').count()).toBe(authenticated ? 1 : 2)
    await expect(page.getByTestId('network-globe')).toHaveAttribute('aria-hidden', 'true')
    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    expect(hrefs.every((href) => ['/home', '/login', '/dashboard', '/model-plaza'].includes(href!))).toBe(true)
    await expect(page.getByTestId('landing-plaza')).toHaveAttribute('href', '/model-plaza')

    await page.waitForTimeout(300)
    expect(asked).toHaveLength(0)
    await page.getByTestId('ip-check-run').click()
    await expect(page.getByTestId('ip-check-grade')).toHaveText('C')
    expect(asked).toHaveLength(1)
    expect(asked[0]!.authorization).toBeUndefined()
    expect(asked[0]!.cookie).toBeUndefined()
  })
}

async function expectFullPage(page: Page, paper: string) {
  const check = page.getByTestId('ip-check')
  await expect(check).toHaveCSS('background-color', paper)
  await expect(page.locator('body')).toHaveCSS('background-color', paper)
  await expect(page.locator('.ag-landing-nav')).toHaveCSS('background-color', paper)
  const bounds = await check.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const root = document.documentElement
    return {
      width: rect.width,
      height: rect.height,
      pageWidth: document.body.clientWidth,
      overflow: root.scrollWidth - root.clientWidth,
      available: root.clientHeight - document.querySelector('header')!.offsetHeight - document.querySelector('footer')!.offsetHeight,
    }
  })
  expect(bounds.overflow).toBeLessThanOrEqual(0)
  expect(bounds.width).toBe(bounds.pageWidth)
  expect(bounds.pageWidth).toBe(await page.evaluate(() => document.documentElement.clientWidth))
  expect(bounds.height).toBeGreaterThanOrEqual(bounds.available - 1)
}

test('fills the viewport and switches language and theme without losing the report', async ({ page }) => {
  await prepare(page, 'light', false)
  let requests = 0
  await page.route('**/api/v1/ip-check', (route) => {
    requests++
    return route.fulfill({ json: { code: 0, data: report } })
  })
  await page.goto('/home', { waitUntil: 'networkidle' })
  const language = page.getByTestId('locale-toggle')
  const run = page.getByTestId('ip-check-run')
  const theme = page.locator('.ag-theme-toggle')
  await expectFullPage(page, 'rgb(255, 255, 255)')
  await expect(run).toBeInViewport()
  await expect(language).toHaveText('中文')
  await language.click()
  await expect(run).toContainText('开始检查')
  await expect(language).toHaveText('English')
  await theme.click()
  await expectFullPage(page, 'rgb(0, 0, 0)')
  expect(requests).toBe(0)
  await run.click()
  await expect(page.getByTestId('ip-check-verdict')).toHaveText('有些记号')
  await language.click()
  await expect(page.getByTestId('ip-check-verdict')).toHaveText('A few marks')
  await expect(page.locator('[data-check="language"]')).toBeVisible()
  await expectFullPage(page, 'rgb(0, 0, 0)')
  await theme.click()
  await expectFullPage(page, 'rgb(255, 255, 255)')
  await expect(page.getByTestId('ip-check-score')).toHaveText('55')
  expect(requests).toBe(1)
})

test('keeps the error translated and the retry accessible on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await prepare(page, 'dark', false, 'user', 'zh')
  let requests = 0
  await page.route('**/api/v1/ip-check', (route) => {
    requests++
    if (requests === 1) return route.fulfill({ status: 429 })
    const data = { ...report, version: 6, ip: '2001:0db8:1111:2222:3333:4444:5555:6666', ptr: 'long'.repeat(15) + '.example.org' }
    return route.fulfill({ json: { code: 0, data } })
  })
  await page.goto('/home', { waitUntil: 'networkidle' })
  const run = page.getByTestId('ip-check-run')
  await expect(run).toBeInViewport()
  await run.click()
  await expect(page.getByRole('alert')).toContainText('请过一分钟再试')
  await page.getByTestId('locale-toggle').click()
  await expect(page.getByRole('alert')).toContainText('Please try again in a minute')
  await expect(page.getByTestId('landing-entry')).toHaveCSS('white-space', 'nowrap')
  expect(requests).toBe(1)
  await run.click()
  await expect(page.getByTestId('ip-check-result')).toContainText('2001:0db8')
  await page.locator('.ag-ipcheck-privacy > summary').click()
  await expectFullPage(page, 'rgb(0, 0, 0)')
  expect(requests).toBe(2)
})

// The answer shows the way to the visitor's network on the same earth (owner, 24 December 2026).
for (const width of [1440, 768, 390, 320]) {
  test(`the answer draws the route and stays in its frame at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await prepare(page, 'light', false)
    await page.route('**/api/v1/ip-check', (request) => request.fulfill({ json: { code: 0, data: report } }))
    await page.goto('/home', { waitUntil: 'networkidle' })
    await page.getByTestId('ip-check-run').click()
    await expect(page.locator('[data-trace]')).toHaveCount(6)
    // On a phone the rooms of the cities wait behind their name.
    const ways = page.locator('.ag-ipcheck-ways > summary')
    if (width < 768) await ways.click()
    else await expect(ways).toBeHidden()
    await expect(page.locator('[data-trace="LON"]')).toBeVisible()
    await expect(page.locator('[data-trace="LON"]')).toContainText('AMAZON-02')
    await expect(page.locator('[data-check="rpki"]')).toContainText('valid')
    await expect(page.locator('[data-check="webrtc"]')).toContainText('198.51.100.7')
    await expect(page.getByTestId('ip-check-advice')).toContainText('WebRTC')
    await expect(page.getByTestId('network-globe')).toBeVisible()
    await page.waitForTimeout(1500)
    const picture = () => page.getByTestId('network-globe').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const first = await picture()
    await expect.poll(async () => (await picture()) === first).toBe(false)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    const heights = await page.locator('.ag-ipcheck-line').evaluateAll((lines) => lines.map((line) => (line as HTMLElement).offsetHeight))
    // A long English name may wrap on a tablet; from a desktop on every line stands level.
    if (width >= 1024) expect(new Set(heights).size).toBe(1)
  })
}

// The earth of the landing page (owner, 24 December 2026): it turns, it is drawn in the screen's own pixels, and who asks
// for less motion gets one still picture.
for (const motion of ['no-preference', 'reduce'] as const) {
  test(`the earth ${motion === 'reduce' ? 'stands still when asked' : 'turns'} and is sharp`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion })
    await prepare(page, 'light', false)
    await page.goto('/home', { waitUntil: 'networkidle' })
    const globe = page.getByTestId('network-globe')
    await expect(globe).toBeVisible()
    const picture = () => globe.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const sharp = await globe.evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth / Math.min(devicePixelRatio, 3))
    expect(sharp).toBeGreaterThan(0.6)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    const first = await picture()
    await page.waitForTimeout(400)
    expect((await picture()) === first).toBe(motion === 'reduce')
  })
}
