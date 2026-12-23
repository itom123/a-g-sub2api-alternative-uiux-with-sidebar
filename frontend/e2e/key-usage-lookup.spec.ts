import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

const counts = {
  requests: 875_000, input_tokens: 9_812_457_152, output_tokens: 421_030_048,
  cache_creation_tokens: 100_000, cache_read_tokens: 520_840_900, total_tokens: 7_899_876_543_211_234,
  actual_cost: 128_701.8,
}
const example = {
  mode: 'quota_limited', status: 'active', isValid: true,
  quota: { used: 123456.9, limit: 246913.8, remaining: 123456.9 },
  rate_limits: [
    { window: '5h', used: 441.8, limit: 1500 },
    { window: '1d', used: 2301, limit: 4000 },
    { window: '7d', used: 8570, limit: 20000 },
  ],
  usage: { today: counts, total: counts, rpm: 32, tpm: 28803 },
  daily_usage: [{ ...counts, date: '2026-04-14', cache_write_tokens: 100_000 }],
  model_stats: [{ ...counts, model: 'studio-extended-context-language-model-with-a-long-version-name' }],
}

for (const locale of ['zh', 'en'] as const) {
  test(`public key details fit the page and clear on edit · ${locale}`, async ({ page }) => {
    await prepare(page, 'light', false, 'user', locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const requests: URL[] = []
    await page.route(url => url.pathname === '/v1/usage', route => {
      requests.push(new URL(route.request().url()))
      return route.fulfill({ json: example })
    })
    await page.goto('/key-usage')
    const input = page.getByLabel(locale === 'zh' ? 'API 密钥' : 'API key', { exact: true })
    await expect(input).toBeVisible()
    await input.fill('fixture-only')
    await input.press('Enter')
    await expect(page.getByRole('meter')).toHaveCount(4)
    await expect(page.getByRole('meter').first()).toHaveAttribute('aria-valuenow', '50')
    await expect(page.getByRole('meter').first()).toContainText('50%')
    await expect(page.getByRole('table')).toHaveCount(2)
    await expect(page.getByRole('table').last()).toContainText('7,899,876,543,211,234')
    const options = page.locator('.lookup-dates button')
    await options.nth(1).click()
    await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => requests.length).toBe(2)
    const params = requests[1].searchParams
    expect(Date.parse(params.get('end_date')!) - Date.parse(params.get('start_date')!)).toBe(6 * 86_400_000)
    await options.nth(3).click()
    const dates = page.locator('.lookup-custom input')
    await dates.last().fill('2000-01-01')
    await expect(page.locator('#lookup-invalid')).toBeVisible()
    await expect(page.locator('.lookup-custom button')).toBeDisabled()
    await dates.last().fill(params.get('end_date')!)
    await expect(page.locator('.lookup-custom button')).toBeEnabled()
    await page.evaluate(() => document.fonts.ready)
    const widths = (page.viewportSize()?.width ?? 0) < 768 ? [320, 390, 480] : [768, 1024, 1280, 1440]
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => {
        const all = document.querySelectorAll<HTMLElement>('.lookup-main, .lookup-query, .lookup-custom, .lookup-amount, .lookup-stats dd, .lookup-stats strong, .breakdown, .breakdown td')
        return [...all].filter(e => e.clientWidth === 0 || e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName)
      })).toEqual([])
    }
    await input.fill('second-fixture')
    await expect(page.getByRole('meter')).toHaveCount(0)
    await expect(page.getByRole('table')).toHaveCount(0)
    expect(requests).toHaveLength(2)
  })
}
