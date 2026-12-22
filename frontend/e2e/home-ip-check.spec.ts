import { test, expect, type Page } from '@playwright/test'
import { prepare } from './fixtures'

const report = {
  ip: '203.0.113.24', version: 4, public: true, asn: 16509, as_name: 'AMAZON-02 - Amazon.com, Inc., US', prefix: '203.0.112.0/20',
  country: 'JP', registry: 'apnic', ptr: '', type: 'datacenter', score: 55, grade: 'C', verdict: 'caution', unverified: 0,
  checked_at: '2026-12-06T18:00:00Z',
  checks: [
    { id: 'tor', group: 'anonymity', state: 'clear', weight: 80 },
    { id: 'vpn', group: 'anonymity', state: 'clear', weight: 45 },
    { id: 'relay', group: 'anonymity', state: 'clear', weight: 25 },
    { id: 'datacenter', group: 'network', state: 'hit', detail: '203.0.112.0/20', weight: 45 },
    { id: 'dnsbl:dronebl', group: 'lists', state: 'clear', detail: 'dnsbl.dronebl.org', weight: 15 },
  ],
}

for (const authenticated of [false, true]) {
  test(`the home page is only the IP check (${authenticated ? 'signed in' : 'visitor'})`, async ({ page }) => {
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
    expect(text).not.toMatch(/Pac-Man|Model Plaza|pricing|Available channels|Docs|USD/i)
    expect(await page.locator('canvas').count()).toBe(0)
    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    expect(hrefs.every((href) => href === '/home' || href === '/login' || href === '/dashboard')).toBe(true)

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
  await prepare(page, 'dark', true, 'user', 'zh')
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
  await page.locator('summary').click()
  await expectFullPage(page, 'rgb(0, 0, 0)')
  expect(requests).toBe(2)
})
