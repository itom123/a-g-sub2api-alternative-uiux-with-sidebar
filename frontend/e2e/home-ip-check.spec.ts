import { test, expect } from '@playwright/test'
import { prepare } from './fixtures'

// Owner, 6 December 2026: the public home is the IP check and nothing else (no game, model plaza, pricing, docs or
// anything about the business), in kind words, clear that no data is collected; the check is never tied to an account.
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
    // Nothing about the business anywhere on the page.
    const text = await page.locator('body').innerText()
    expect(text).not.toMatch(/Pac-Man|Model Plaza|pricing|Available channels|Docs|USD/i)
    expect(await page.locator('canvas').count()).toBe(0)
    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    expect(hrefs.every((href) => href === '/home' || href === '/login' || href === '/dashboard')).toBe(true)

    // Nothing is asked until the visitor presses the button.
    await page.waitForTimeout(300)
    expect(asked).toHaveLength(0)
    await page.getByTestId('ip-check-run').click()
    await expect(page.getByTestId('ip-check-grade')).toHaveText('C')
    expect(asked).toHaveLength(1)
    // Never tied to an account: no Authorization header and no cookies on the request.
    expect(asked[0]!.authorization).toBeUndefined()
    expect(asked[0]!.cookie).toBeUndefined()
  })
}
