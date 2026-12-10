import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Synthetic acceptance prices deliberately span six orders of magnitude.
function quote(input: number | null, output: number | null, cache: number | null) {
  return { billing_mode: 'token', input_price: input, output_price: output, cache_read_price: cache, cache_write_price: null,
    cache_write_1h_price: null, cache_write_12h_price: null, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] }
}
function group(id: number, provider: string, model: string, pricing: ReturnType<typeof quote>, personal?: number) {
  return { id, name: `${provider} 验收分组`, description: '', platform: provider, subscription_type: 'standard', rate_multiplier: .25,
    user_rate_multiplier: personal, is_exclusive: false, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1,
    image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
    models: [{ name: model, platform: provider, pricing, official_pricing: null }] }
}
const groups = [
  group(11, 'deepseek', 'deepseek-low-test', quote(1e-9, 4e-9, 1e-11)),
  group(12, 'kimi', 'kimi-test', quote(1e-7, 5e-7, 1e-8)),
  group(13, 'openai', 'gpt-test', quote(2e-6, 1e-5, 1e-7)),
  group(14, 'anthropic', 'claude-expensive-test', quote(1e-4, 5e-4, 1e-5)),
  group(15, 'openai', 'zero-personal-rate-test', quote(2e-6, 1e-5, 1e-7), 0),
  group(16, 'deepseek', 'partially-priced-test', quote(null, 2e-6, null))
]
async function fixtures(page: Page) {
  let hidden = false
  const writes: string[] = []
  const monitoring: string[] = []
  page.on('request', request => {
    if (/\/channel-monitor/.test(request.url())) monitoring.push(request.url())
    if (/\/api\/v1\/(admin\/)?(channels|settings\/pricing)/.test(request.url()) && request.method() !== 'GET') writes.push(request.url())
  })
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '')
    if (path === '/currency') return route.fulfill({ json: { cnyPerUsd: 7, source: 'synthetic test', rateDate: '2026-12-10', updatedAt: '2026-12-10T12:00:00Z', nextRefreshAt: '2099-01-01T00:00:00Z' } })
    if (path === '/model-plaza') {
      const data = structuredClone(groups)
      if (hidden) Object.assign(data[3].models[0], { pricing_hidden: true })
      return route.fulfill({ json: { code: 0, data: { description: '合成数据，仅用于交互验收。', groups: data } } })
    }
    if (path === '/channels/available') return route.fulfill({ json: { code: 0, data: [] } })
    if (path === '/groups/available') return route.fulfill({ json: { code: 0, data: groups } })
    if (path === '/groups/rates') return route.fulfill({ json: { code: 0, data: { 15: 0 } } })
    return route.fallback()
  })
  return { hideExpensive: () => { hidden = true }, writes, monitoring }
}
async function noOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const theme of ['light', 'dark'] as const) {
  test(`wide-range comparison is interactive and precise ${theme}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/model-plaza')
    const explorer = page.getByTestId('price-comparison-explorer')
    const chart = page.getByTestId('comparison-chart')
    await expect(explorer).toBeVisible()
    await expect(page.getByTestId('comparison-scale-log')).toHaveAttribute('aria-pressed', 'true')
    await expect(explorer).toContainText('deepseek-low-test')
    await expect(explorer).toContainText('claude-expensive-test')
    await page.getByTestId('comparison-mode-3d').click()
    await expect(page.getByTestId('comparison-series').first()).toBeVisible()
    await noOverflow(page)
    const initialYaw = await chart.getAttribute('data-yaw')
    await chart.focus()
    await page.keyboard.press('ArrowRight')
    await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
    const zoom = await chart.getAttribute('data-zoom')
    await page.getByTestId('comparison-zoom-in').click()
    await expect(chart).not.toHaveAttribute('data-zoom', zoom!)
    await page.getByTestId('comparison-reset').click()
    await expect(chart).toHaveAttribute('data-yaw', initialYaw!)
    await chart.scrollIntoViewIfNeeded()
    const box = (await chart.boundingBox())!
    if (info.project.name === 'phone') {
      const client = await page.context().newCDPSession(page)
      const mark = (await chart.locator('.cmp-hit').first().boundingBox())!
      const start = { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 }
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 20, y: start.y }] })
      await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
      const firstMove = await chart.getAttribute('data-yaw')
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 50, y: start.y }] })
      await expect(chart).not.toHaveAttribute('data-yaw', firstMove!)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await client.detach()
    } else {
      await page.mouse.move(box.x + box.width * .35, box.y + box.height * .5)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * .55, box.y + box.height * .5, { steps: 6 })
      await page.mouse.up()
    }
    await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
    await page.getByTestId('comparison-reset').click()
    await explorer.getByTestId('comparison-legend-item').filter({ hasText: 'deepseek-low-test' }).click()
    await expect(page.getByTestId('comparison-selection-panel')).toContainText('¥0.00175')
    await page.getByTestId('comparison-scale-linear').click()
    await expect(page.getByTestId('comparison-scale-linear')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('comparison-scale-log').click()
    await page.screenshot({ path: info.outputPath(`price-3d-${theme}.png`), fullPage: true })
    await page.getByTestId('comparison-mode-2d').click()
    await expect(page.getByTestId('comparison-mode-2d')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('comparison-selection-panel')).toBeVisible()
    expect(await explorer.locator('.cmp-flat-plot').evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`price-2d-${theme}.png`), fullPage: true })
    await page.getByTestId('pricing-view-table').click()
    const details = page.getByTestId('pricing-detail-tables')
    await expect(details).toBeVisible()
    await expect(details).toContainText('zero-personal-rate-test')
    const cache = details.locator('.pricing-cache-details').first()
    // Missing cache write values never need an empty expanded card.
    if (await cache.count()) {
      await cache.locator('summary').click()
      await expect(cache).toHaveAttribute('open', '')
    }
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`price-table-${theme}.png`), fullPage: true })
    await page.getByTestId('pricing-view-compare').click()
    await expect(page.getByTestId('comparison-mode-2d')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('comparison-selection-panel')).toContainText('deepseek-low-test')
    expect(observations.writes).toEqual([])
    expect(observations.monitoring).toEqual([])
    expect(errors).toEqual([])
  })

  test(`redacted refresh removes a previously visible comparison ${theme}`, async ({ page }) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    await page.goto('/model-plaza')
    const explorer = page.getByTestId('price-comparison-explorer')
    await expect(explorer).toContainText('claude-expensive-test')
    observations.hideExpensive()
    await page.getByRole('button', { name: '刷新价格', exact: true }).click()
    await expect(explorer).not.toContainText('claude-expensive-test')
    expect(observations.writes).toEqual([])
  })
}

for (const layoutTheme of ['light', 'dark'] as const) test(`compact layouts remain legible at phone, tablet and wide desktop widths ${layoutTheme}`, async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Extra responsive widths run once.')
  await prepare(page, layoutTheme, true, 'user', 'zh')
  await fixtures(page)
  await page.goto('/model-plaza')
  for (const width of [360, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.getByTestId('pricing-view-compare').click()
    await page.getByTestId('comparison-mode-3d').click()
    await expect(page.getByTestId('comparison-chart')).toBeVisible()
    await noOverflow(page)
    await page.getByTestId('pricing-view-table').click()
    await expect(page.getByTestId('pricing-detail-tables')).toBeVisible()
    await noOverflow(page)
    if (width >= 1024) {
      const table = page.locator('table[aria-label="模型实付价格"]').first()
      const tableWidth = (await table.boundingBox())!.width
      const identityWidth = (await table.locator('tbody td').first().boundingBox())!.width
      expect(identityWidth / tableWidth).toBeLessThan(.28)
    }
    await page.screenshot({ path: info.outputPath(`compact-table-${layoutTheme}-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.getByTestId('pricing-view-compare').click()
  await page.evaluate(() => { document.documentElement.style.zoom = '1.25' })
  await noOverflow(page)
  const workspace = (await page.getByTestId('pricing-workspace').boundingBox())!
  expect(workspace.x + workspace.width).toBeLessThanOrEqual(1281)
  await page.screenshot({ path: info.outputPath(`comparison-zoom125-${layoutTheme}.png`), fullPage: true })
})
