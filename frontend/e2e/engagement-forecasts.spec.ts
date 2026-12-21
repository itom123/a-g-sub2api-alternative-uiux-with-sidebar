import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Engagement dashboard: synthetic customers only; forecasts, filters, model details and customer insights.

const cdf = (rate: number) => Array.from({ length: 30 }, (_, k) => Number((1 - (1 - rate) ** (k + 1)).toFixed(4)))
const interval = (mean: number) => ({ mean, p10: mean * 0.6, p50: mean * 0.95, p90: mean * 1.5 })

function customer(id: number, email: string, overrides: Record<string, unknown> = {}) {
  return {
    user_id: id, email, username: '', balance: 20, level: 2, level_progress: 0.4, lifetime_points: 2600, points_30d: 900,
    condition: 'thriving', vitality: 1, sustainable_share: 1.1,
    engagement: { contribution_30d: 700, qualifying_weeks: 2, lifetime_weeks: 3, commitment: 1, tenure_days: 40 },
    p_alive: 0.98, active_day_chance: 0.7, expected_daily_spend: 1.5, mean_paid_day: 2.2, balance_share: 1, active_days_30d: 20,
    spend_30d: 45, trend: 0.12, last_active_day: new Date().toISOString(), history_days: 50, daily_balance_spend: 1.4, runway_days: 14.3,
    topups: 3, topup_total: 60, last_topup_at: new Date(Date.now() - 9 * 86_400_000).toISOString(), typical_topup: 20, topup_hazard_today: 0.02,
    forecast: { topup_cdf: cdf(0.02), p_topup_1d: 0.02, p_topup_7d: 0.13, p_topup_30d: 0.45, next_topup_days: null, expected_topup_amount_30d: 9,
      spend_7d: interval(10), spend_30d: interval(45), balance_spend_30d: interval(45), p_deplete_7d: 0.05, p_deplete_30d: 0.7, depletion_days: 14.1,
      active_days_30d: 21 },
    drivers: [{ feature: 'runway', effect: -0.4, value: 14.3 }, { feature: 'frequency', effect: 0.2, value: 0.05 }],
    ...overrides,
  }
}

const customers = [
  customer(11, 'runway.short@example.test', { balance: 1.2, runway_days: 0.9, condition: 'cooling',
    forecast: { ...customer(0, '').forecast, topup_cdf: cdf(0.2), p_topup_1d: 0.2, p_topup_7d: 0.79, p_topup_30d: 0.99, next_topup_days: 2.6, p_deplete_7d: 0.97, depletion_days: 0.8 },
    drivers: [{ feature: 'runway', effect: 1.2, value: 0.9 }, { feature: 'overdue', effect: 0.6, value: 6.2, reference: 5 }] }),
  customer(12, 'steady.monthly@example.test'),
  customer(13, 'quiet.since.november@example.test', { p_alive: 0.21, condition: 'lapsing', runway_days: null, expected_daily_spend: 0.04,
    forecast: { ...customer(0, '').forecast, topup_cdf: cdf(0.002), p_topup_1d: 0.002, p_topup_7d: 0.014, p_topup_30d: 0.06 },
    drivers: [{ feature: 'idle', effect: -0.9, value: 26 }] }),
]

const overview = {
  computed_at: new Date().toISOString(), ledger_through: new Date().toISOString(), paths: 4000,
  summary: { registered: 3, customers: 3, active_7d: 2, expected_active: 2.2, expected_topups_7d: 0.93, expected_topups_30d: 1.5,
    expected_topup_amount_30d: 30.3, expected_spend_30d: 120, expected_balance_spend_30d: 100, balances: 41.2, likely_topup_7d: 1, deplete_7d: 1, at_risk: 1 },
  model: {
    fitted_at: new Date().toISOString(),
    activity: { alpha: 1.95, beta: 0.99, gamma: 0.022, delta: 7.98, log_likelihood: -228.9, users: 3, fitted: true },
    spend: { p: 0.51, q: 1.16, gamma: 3.75, zero_share: 0.01, users: 3, fitted: true },
    topup: { features: ['topped_up', 'overdue', 'frequency', 'runway', 'idle', 'never_active', 'vitality'], coefficients: [-3, -0.24, -0.62, 0.62, -0.68, 0.29, 0.21, 0],
      mean: null, scale: null, rows: 180, events: 12, users: 3, base_rate: 0.067, full: true },
    backtest: { cutoffs: 30, predictions: 87, events: 20, brier: 0.16, base_brier: 0.257, skill: 0.378 },
    topup_amount: { median: 15, count: 12 }, balance_share: 0.8, typical_gap_days: 3.5, version: 'engagement-propensity-2',
    windows: { spend_days: 90, spend_half_life_days: 30, hazard_days: 90, horizon_days: 30, backtest_days: 30 },
  },
  customers,
}

function detail(id: number) {
  const base = customers.find((c) => c.user_id === id) ?? customers[0]!
  const history = Array.from({ length: 60 }, (_, k) => ({ day: new Date(Date.now() - (59 - k) * 86_400_000).toISOString(), requests: k % 3 ? 40 : 0,
    spend: k % 3 ? 1.6 : 0, balance_spend: k % 3 ? 1.6 : 0, points: k % 3 ? 30 : 0, topup: k === 40 ? 20 : 0, vitality: 1 }))
  return {
    ...base,
    forecast: { ...base.forecast, spend_path: Array.from({ length: 30 }, (_, k) => interval(1.5 * (k + 1))) },
    history, hours: Array.from({ length: 24 }, (_, h) => (h >= 20 && h <= 22 ? 0.12 : 0.016)), weekdays: [0.2, 0.18, 0.16, 0.14, 0.12, 0.1, 0.1],
    peak_hours: [20, 21, 22], models: [{ model: 'example-model-large', usd: 30, share: 0.7 }, { model: 'example-model-small', usd: 13, share: 0.3 }],
    momentum: { reserve: 400, reserve_cap: 900, upkeep: 4, earned: 120, kept: 120, sustainable: 130, condition: base.condition },
    activity: { x: 30, tx: 49, n: 49 }, spend: { p: 0.51, shape: 20, rate: 40, zero_share: 0.01, paid_days: 18 },
    topup_history: [{ at: new Date(Date.now() - 9 * 86_400_000).toISOString(), amount: 20, source: 'payment' }, { at: new Date(Date.now() - 30 * 86_400_000).toISOString(), amount: 20, source: 'admin' }],
  }
}

async function openPage(page: Page, theme: 'light' | 'dark', locale: 'en' | 'zh') {
  await prepare(page, theme, true, 'admin', locale)
  await page.route('**/api/v1/admin/engagement/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const match = path.match(/\/customers\/(\d+)$/)
    await route.fulfill({ json: { code: 0, data: match ? detail(Number(match[1])) : overview } })
  })
  await page.goto('/admin/engagement', { waitUntil: 'networkidle' })
}

for (const theme of ['light', 'dark'] as const) {
 for (const locale of ['zh', 'en'] as const) {
  test(`engagement forecasts read and open a customer (${theme}, ${locale})`, async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await openPage(page, theme, locale)
    await expect(page.getByTestId('header-breadcrumb')).toContainText(locale === 'zh' ? '积极度' : 'Engagement')
    await expect(page).toHaveTitle(locale === 'zh' ? /积极度/ : /Engagement/)
    await expect(page.getByTestId('engagement-model')).toContainText('engagement-propensity-2')
    await expect(page.getByTestId('engagement-p7-11')).toHaveText('79%')
    await expect(page.getByTestId('engagement-distribution')).toBeVisible()
    await expect(page.locator('body')).not.toContainText(/Usage Town|\u5c0f\u9547|internal beta|\u5185\u6d4b/)
    const curve = page.getByTestId('engagement-forecast-chart')
    await expect(curve.locator('canvas')).toHaveCount(1)
    await page.getByTestId('engagement-horizon-7').click()
    await expect(page.getByTestId('engagement-horizon-7')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('engagement-horizon-30').click()
    // Reliability is optional; fitting remains an explicit action, never triggered by browsing.
    await expect(page.getByTestId('engagement-model').locator('details')).not.toHaveAttribute('open', '')
    await page.getByTestId('engagement-model').locator('summary').click()
    await expect(page.getByTestId('engagement-refit')).toBeVisible()
    await page.getByTestId('engagement-model').locator('summary').click()
    // The page never scrolls sideways, at any width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: info.outputPath(`engagement-${theme}-${locale}.png`), fullPage: true })

    await page.getByTestId('engagement-filter-risk').click()
    await expect(page.getByText('quiet.since.november@example.test')).toBeVisible()
    await expect(page.getByText('runway.short@example.test')).toHaveCount(0)
    await page.getByTestId('engagement-filter-all').click()

    await page.getByRole('button', { name: /runway.short@example.test/ }).focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByTestId('engagement-detail')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('engagement-detail-p7')).toHaveText('79%')
    await expect(dialog.locator('canvas')).toHaveCount(2)
    await expect(dialog).not.toContainText(/Usage Town|\u5c0f\u9547/)
    const dialogBounds = await dialog.boundingBox()
    expect(dialogBounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await expect(dialog.locator('.ag-engagement-detail-stats > div')).toHaveCount(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    // The dialog fades in; the picture is of the settled dialog.
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath(`engagement-detail-${theme}-${locale}.png`) })
    expect(errors).toEqual([])
  })
 }
}

test('legacy addresses lead to their successors', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await page.route('**/api/v1/admin/engagement/**', (route) => route.fulfill({ json: { code: 0, data: overview } }))
  await page.goto('/admin/town', { waitUntil: 'networkidle' })
  await expect(page).toHaveURL(/\/admin\/engagement$/)
  await page.goto('/town', { waitUntil: 'networkidle' })
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('narrow layout, failed refresh, empty population and a customer without history', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 320, height: 800 })
  await openPage(page, 'light', 'en')
  expect(await page.getByTestId('engagement-distribution').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.route('**/api/v1/admin/engagement/customers/11**', (route) => route.fulfill({ json: { code: 0, data: {
    ...detail(11), history: [], models: null, topup_history: null, peak_hours: null, weekdays: null, drivers: null,
  } } }))
  await page.getByRole('button', { name: /runway.short@example.test/ }).click()
  await expect(page.getByTestId('engagement-detail')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1')
  await expect(page.getByTestId('engagement-detail').locator('canvas')).toHaveCount(2)
  const body = page.locator('.modal-body')
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  // All lower sections can be reached with the dialog's own scroll, including the indicators.
  await page.getByText('Engagement indicators', { exact: true }).scrollIntoViewIfNeeded()
  await expect(page.getByText('Engagement indicators', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('engagement-narrow-detail-bottom.png') })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('engagement-detail')).toHaveCount(0)

  // Refresh failures preserve the last reading, while a successful empty reading replaces it.
  await page.route('**/api/v1/admin/engagement/refresh**', (route) => route.fulfill({ status: 503, json: { message: 'disabled' } }))
  await page.getByTestId('engagement-model').locator('summary').click()
  await page.getByTestId('engagement-refit').click()
  await expect(page.getByRole('alert')).toContainText('Forecasting is switched off')
  await expect(page.getByTestId('engagement-p7-11')).toBeVisible()
  await page.route('**/api/v1/admin/engagement/overview**', (route) => route.fulfill({ json: { code: 0, data: {
    ...overview, customers: [], summary: Object.fromEntries(Object.entries(overview.summary).map(([key]) => [key, 0])),
  } } }))
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByTestId('engagement-forecast-chart').locator('canvas')).toHaveCount(0)
  await expect(page.getByTestId('engagement-forecast-chart')).toContainText('Forecasts appear once')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  expect(errors).toEqual([])
})
