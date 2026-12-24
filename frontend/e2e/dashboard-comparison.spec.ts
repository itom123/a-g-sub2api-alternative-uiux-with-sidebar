import { gotoPortal } from './page-readiness'
import { test, expect } from '@playwright/test'
import { prepare, keyActivityFixture } from './fixtures'
import { assertPairedGeometry } from './paired-trend-geometry'
import { openView } from './account-page'
import type { TrendDataPoint } from '../src/types'

const shots = `${process.env.ART || 'test-results/dashboard-v2'}/shots`
const buckets = { input_tokens: 487191835, cache_creation_tokens: 129913273, cache_read_tokens: 6254396153, output_tokens: 22446094 }
const stats = { total_requests: 38081, total_tokens: 6893947355, total_input_tokens: buckets.input_tokens, total_cache_creation_tokens: buckets.cache_creation_tokens, total_cache_read_tokens: buckets.cache_read_tokens, total_output_tokens: buckets.output_tokens, total_cache_tokens: buckets.cache_creation_tokens + buckets.cache_read_tokens, total_cost: 500, total_actual_cost: 2122.42 / 7, average_duration_ms: 13206.111 }
function points(length: number, hourly = false): TrendDataPoint[] {
  return Array.from({ length }, (_, index) => ({ date: hourly ? `2026-11-01 ${String(index).padStart(2, '0')}:00` : `2026-10-${String(index + 1).padStart(2, '0')}`, requests: 1, input_tokens: 1000000 + index * 1700, output_tokens: 7000, cache_creation_tokens: 80000, cache_read_tokens: 200000000 + index * 1000000, total_tokens: 201087000 + index * 1001700, cost: 10, actual_cost: index % 3 ? 70 + index : 0 }))
}

for (const locale of ['en', 'zh'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`${locale} ${theme} large metrics and aligned native time axes`, async ({ page }, info) => {
    const runtimeErrors: string[] = []
    page.on('pageerror', error => runtimeErrors.push(error.message))
    await prepare(page, theme, true, 'user', locale)
    let trend = points(7)
    await page.route('**/api/v1/usage/stats**', route => route.fulfill({ json: { code: 0, data: stats } }))
    await page.route('**/api/v1/usage/dashboard/stats**', route => route.fulfill({ json: { code: 0, data: { ...stats, total_api_keys: 7, active_api_keys: 7, today_actual_cost: 719.97 / 7, rpm: 2, tpm: 216293, by_platform: [] } } }))
    await page.route('**/api/v1/usage/dashboard/snapshot-v2**', route => route.fulfill({ json: { code: 0, data: { trend, models: [], groups: [], key_activity_status: 'available', key_activity: keyActivityFixture() } } }))
    await gotoPortal(page, '/dashboard')
    const figures = page.getByTestId('primary-metrics')
    await expect(figures).toContainText('6.89B')
    await expect(figures).toContainText('13.21s')
    await expect(figures).toContainText('2,122.42')
    // The spending chart stands on the page, the token chart and every exact value under the tab below it.
    await openView(page, 'tokens')
    const exact = page.getByTestId('exact-values')
    const fold = exact.locator('button[data-fold]')
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await expect(exact).toContainText('6,893,947,355')
    await expect(exact).toContainText('13,206.111')
    await expect(exact).toContainText('487,191,835')
    // Today's spend waits here in the ledger's own currency: 719.97 / 7.
    await expect(exact).toContainText('102.852')
    await fold.click()
    const geometry = await assertPairedGeometry(page)
    await info.attach('native-chart-geometry', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' })
    const spend = page.getByTestId('account-insights-charts').first()
    const tokens = page.getByTestId('account-insights-charts').last()
    const readout = page.getByTestId('account-trend-readout')
    // A stale observer delivery must not leave a chart collapsed inside its full-width container.
    await spend.locator('canvas').evaluate(canvas => {
      const chart = (canvas as HTMLCanvasElement & { accountTrendChart?: any }).accountTrendChart
      chart.resize(0, chart.height)
    })
    await assertPairedGeometry(page)
    // A day picked on one chart is marked on the other (owner, 5 December: "vertically comparable and … cross-referencing
    // each other"), by the keys as by the pointer, whichever chart it is picked on. The pointer leaves the plots first.
    await page.mouse.move(0, 0)
    await spend.focus(); await page.keyboard.press('Home')
    await expect(spend).toContainText('2026-10-01')
    await expect(readout).toContainText('2026-10-01')
    await page.keyboard.press('ArrowRight')
    await expect(readout).toContainText('2026-10-02')
    await page.keyboard.press('Escape')
    await expect(readout).not.toContainText('2026-10-0')
    await tokens.focus(); await page.keyboard.press('End')
    await expect(spend).toContainText('2026-10-07')
    await page.keyboard.press('Escape')
    await expect(spend).not.toContainText('2026-10-0')
    const costCanvas = spend.locator('canvas')
    await costCanvas.scrollIntoViewIfNeeded()
    const point = await costCanvas.evaluate(canvas => {
      const chart = (canvas as HTMLCanvasElement & { accountTrendChart?: any }).accountTrendChart
      return { x: chart.scales.x.getPixelForValue(2), y: (chart.chartArea.top + chart.chartArea.bottom) / 2 }
    })
    await costCanvas.hover({ position: point })
    await expect(readout).toContainText('2026-10-03')
    // What the day cost is said by the chart that draws the cost, beside its name.
    await expect(spend.locator('.account-trend-pick')).toHaveText(['2026-10-03', '¥504.00'])
    await readout.getByRole('checkbox').first().click()
    await expect(readout.getByRole('checkbox').first()).toHaveAttribute('aria-checked', 'false')
    await assertPairedGeometry(page)
    await readout.getByRole('checkbox').first().click()
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: `${shots}/second-${info.project.name}-${locale}-${theme}-overview.png`, scale: 'css' })
    await spend.screenshot({ path: `${shots}/second-${info.project.name}-${locale}-${theme}-charts.png`, scale: 'css' })
    const input = spend.locator('canvas')
    await input.scrollIntoViewIfNeeded()
    const cursor = await input.evaluate(canvas => {
      const chart = (canvas as HTMLCanvasElement & { accountTrendChart?: any }).accountTrendChart
      return { x: chart.scales.x.getPixelForValue(2), y: (chart.chartArea.top + chart.chartArea.bottom) / 2 }
    })
    await input.hover({ position: cursor })
    await expect(readout).toContainText('2026-10-03')
    await tokens.screenshot({ path: `${shots}/second-${info.project.name}-${locale}-${theme}-crossread.png`, scale: 'css' })
    for (const next of [points(30), points(24, true), points(1), points(7).map(point => ({ ...point, actual_cost: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0 }))]) {
      trend = next
      await page.getByRole('button', { name: locale === 'zh' ? '刷新' : 'Refresh', exact: true }).last().click()
      await expect.poll(async () => (await assertPairedGeometry(page)).cost.buckets.length).toBe(next.length)
    }
    if (info.project.name === 'desktop') {
      const collapse = page.getByRole('button', { name: locale === 'zh' ? '收起' : 'Collapse', exact: true }).last()
      if (await collapse.isVisible()) { await collapse.click(); await assertPairedGeometry(page) }
    }
    if (info.project.name === 'desktop') for (const width of [1920, 1024, 720, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      await assertPairedGeometry(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    }
    // A queued observer can report a positive size from before the viewport/sidebar changed.
    // Reproduce that delivery without changing the container: both plots must recover to its current size.
    await spend.locator('canvas').evaluate(canvas => {
      const chart = (canvas as HTMLCanvasElement & { accountTrendChart?: any }).accountTrendChart
      chart.resize(chart.width - 48, chart.height)
    })
    await assertPairedGeometry(page)
    trend = []
    await page.getByRole('button', { name: locale === 'zh' ? '刷新' : 'Refresh', exact: true }).last().click()
    await expect(page.getByTestId('account-insights-charts').locator('canvas')).toHaveCount(0)
    trend = points(7)
    await gotoPortal(page, '/usage')
    await page.locator('#usage-tab-charts').click()
    await expect(page.locator('canvas').first()).toBeVisible()
    expect(runtimeErrors).toEqual([])
  })
}
