import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Engagement dashboard: synthetic customers only; forecasts, filters, model details and customer insights.

const cdf = (rate: number) => Array.from({ length: 30 }, (_, k) => Number((1 - (1 - rate) ** (k + 1)).toFixed(4)))
const interval = (mean: number) => ({ mean, p10: mean * 0.6, p50: mean * 0.95, p90: mean * 1.5 })
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

interface Persona {
  condition: string
  segment: string
  payer?: 'subscriber' | 'topup' | 'trial'
  /** Days of use expected in the next seven, spend a day, balance, and the daily chance of a top-up. */
  use?: number
  daily?: number
  balance?: number
  hazard?: number
  idle?: number | null
  topups?: number
  change?: [ratio: number, down: number, up: number] | null
}

function customer(id: number, email: string, { condition, segment, payer = 'topup', use = 5.4, daily = 1.5, balance = 20, hazard = 0.02, idle = 0, topups = 3, change = [1.05, 0.06, 0.12] }: Persona) {
  const p = cdf(hazard)
  const runway = daily > 0.05 ? balance / daily : null
  return {
    user_id: id, email, username: '', balance, condition, score: Math.round((use / 7) * 100),
    change: change && { ratio: change[0], p_down: change[1], p_up: change[2] },
    profile: { payer, subscription_until: payer === 'subscriber' ? ago(-20) : null, segment, value_class: 'C', value_share: 0, paid_30d: topups ? 20 : 0, rhythm: 'workdays',
      client: idle === null ? null : { name: 'Claude Code', share: 0.92 }, model: idle === null ? null : { name: 'example-model-large', share: 0.7 } },
    level: 2, level_progress: 0.4, lifetime_points: 2600, points_30d: 900,
    engagement: { contribution_30d: 700, qualifying_weeks: 2, lifetime_weeks: 3, commitment: 1, tenure_days: 40 },
    expected_daily_spend: daily, mean_active_day: daily * 1.4, balance_share: payer === 'subscriber' ? 0.2 : 1, active_days_30d: Math.round(use * 4),
    spend_30d: daily * 28, last_active_day: idle === null ? null : ago(idle), history_days: 50, daily_balance_spend: daily, runway_days: runway,
    topups, topup_total: topups * 20, last_topup_at: topups ? ago(9) : null, typical_topup: 20, topup_hazard_today: hazard,
    forecast: { p_active_7d: use > 3 ? 0.99 : use / 3, p_active_30d: use > 1 ? 1 : 0.6, active_days_7d: use, active_days_30d: use * 4.2,
      topup_cdf: p, p_topup_1d: p[0]!, p_topup_7d: p[6]!, p_topup_7d_low: p[6]! * 0.8, p_topup_7d_high: Math.min(1, p[6]! * 1.15), p_topup_30d: p[29]!,
      next_topup_days: hazard > 0.023 ? Math.log(0.5) / Math.log(1 - hazard) : null, topups_7d: hazard * 7, topups_30d: hazard * 30, topup_amount_30d: interval(hazard * 30 * 20),
      spend_7d: interval(daily * 7), spend_30d: interval(daily * 30), balance_spend_30d: interval(daily * 30), p_deplete_7d: runway !== null && runway < 7 ? 0.97 : 0.05, p_deplete_30d: 0.7, depletion_days: runway },
    drivers: [{ feature: 'balance', effect: balance < 5 ? 1.2 : -0.4, value: balance }, { feature: 'frequency', effect: 0.6, value: 6.2 }],
  }
}

// One population over every state and every group; the value classes follow from the spend, as the server reads them.
const customers = [
  customer(11, 'runway.short@example.test', { condition: 'cooling', segment: 'recall', use: 3.6, daily: 1.4, balance: 1.2, hazard: 0.2, change: [0.41, 0.93, 0] }),
  customer(12, 'steady.monthly@example.test', { condition: 'steady', segment: 'settled' }),
  customer(13, 'quiet.since.november@example.test', { condition: 'quiet', segment: 'win_back', use: 0.3, daily: 0.04, balance: 6, hazard: 0.002, idle: 26, change: null }),
  customer(14, 'growing.studio@example.test', { condition: 'rising', segment: 'growing', use: 6.8, daily: 24, balance: 130, hazard: 0.11, change: [2.7, 0, 0.97] }),
  customer(15, 'campus.plan@example.test', { condition: 'steady', segment: 'settled', payer: 'subscriber', use: 6.1, daily: 4.2, balance: 3.1 }),
  customer(16, 'weekend.maker@example.test', { condition: 'steady', segment: 'convert', payer: 'trial', use: 4.4, daily: 0.6, balance: 4.8, topups: 0 }),
  customer(17, 'first.week@example.test', { condition: 'new', segment: 'convert', payer: 'trial', use: 5.1, daily: 0.9, balance: 5.2, topups: 0, change: null }),
  customer(18, 'cooling.trial@example.test', { condition: 'cooling', segment: 'convert', payer: 'trial', use: 2.2, daily: 0.2, balance: 3.4, hazard: 0.004, topups: 0, change: [0.35, 0.9, 0.01] }),
  customer(19, 'silent.trial@example.test', { condition: 'quiet', segment: 'trial_over', payer: 'trial', use: 0.4, daily: 0.05, balance: 7.4, hazard: 0.001, idle: 19, topups: 0, change: null }),
  customer(20, 'gone.since.october@example.test', { condition: 'lapsed', segment: 'win_back', use: 0.1, daily: 0.01, balance: 0.6, hazard: 0.001, idle: 61, topups: 1, change: null }),
  customer(21, 'signed.up.only@example.test', { condition: 'not_started', segment: 'start', payer: 'trial', use: 0, daily: 0, balance: 1, hazard: 0, idle: null, topups: 0, change: null }),
  customer(22, 'second.studio@example.test', { condition: 'cooling', segment: 'recall', use: 4.1, daily: 6.3, balance: 22, hazard: 0.06, change: [0.55, 0.86, 0.01] }),
]
const sum = (of: (customer: (typeof customers)[number]) => number) => customers.reduce((total, one) => total + of(one), 0)
const spend30 = sum((one) => one.forecast.spend_30d.mean)
let before = 0
for (const one of [...customers].sort((a, b) => b.forecast.spend_30d.mean - a.forecast.spend_30d.mean)) {
  one.profile.value_class = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C'
  one.profile.value_share = one.forecast.spend_30d.mean / spend30
  before += one.profile.value_share
}

const score = { predictions: 397, events: 81, customers: 12, brier: 0.147, base_brier: 0.164, skill: 0.1, skill_low: -0.07, skill_high: 0.23, auc: 0.79, expected: 119, observed: 81 }
const held = { windows: 1344, raw: 0.53, checked: 0.8, margin: { low: 0.2, high: 0.78 } }
const overview = {
  computed_at: new Date().toISOString(), ledger_through: new Date().toISOString(), paths: 2000,
  summary: { registered: 15, customers: customers.length, active_7d: 8, expected_active_7d: sum((one) => one.forecast.p_active_7d), expected_topups_7d: sum((one) => one.forecast.p_topup_7d),
    expected_topups_30d: sum((one) => one.forecast.p_topup_30d), topup_amount_30d: interval(sum((one) => one.forecast.topup_amount_30d.mean)), spend_30d: interval(spend30), balance_spend_30d: interval(spend30 * 0.9),
    paid_last_30d: 160, balances: sum((one) => one.balance), likely_topup_7d: customers.filter((one) => one.forecast.p_topup_7d >= 0.5).length, deplete_7d: customers.filter((one) => one.forecast.p_deplete_7d >= 0.5).length },
  model: {
    fitted_at: new Date().toISOString(), version: 'engagement-forecast-3',
    activity: { features: ['rate', 'idle', 'paid'], coefficients: [0.5, 1.35, -0.31, 0.31], standard_errors: [0.15, 0.24, 0.23, 0.09], mean: [0.6, 0.6, 0.6], scale: [1.5, 0.9, 0.5], rows: 708, events: 415, users: 12, base_rate: 0.586, full: true },
    topup: { features: ['frequency', 'burn', 'balance'], coefficients: [-3, 0.83, 0.38, -0.65], standard_errors: [0.25, 0.27, 0.33, 0.09], mean: null, scale: null, rows: 378, events: 30, users: 12, base_rate: 0.079, full: true },
    backtest: { cutoffs: 45, activity: { ...score, skill: 0.29, skill_low: 0.13, skill_high: 0.39 }, topup: score, spend: held, total_spend: held, total_topup: held },
    payments_since: ago(54), typical_topup: 15, balance_share: 0.8,
    windows: { training_days: 90, activity_half_life_days: 3, spend_half_life_days: 7, horizon_days: 30 },
  },
  customers,
}

function detail(id: number) {
  const base = customers.find((c) => c.user_id === id) ?? customers[0]!
  const history = Array.from({ length: 60 }, (_, k) => ({ day: ago(59 - k), requests: k % 3 ? 40 : 0,
    spend: k % 3 ? 1.6 : 0, balance_spend: k % 3 ? 1.6 : 0, points: k % 3 ? 30 : 0, topup: k === 40 ? 20 : 0 }))
  return {
    ...base,
    forecast: { ...base.forecast, spend_path: Array.from({ length: 30 }, (_, k) => interval(base.expected_daily_spend * (k + 1))) },
    history, hours: Array.from({ length: 24 }, (_, h) => (h >= 20 && h <= 22 ? 0.12 : 0.03)), peak_hours: [20, 21, 22],
    models: [{ model: 'example-model-large', usd: 30, share: 0.7 }, { model: 'example-model-small', usd: 13, share: 0.3 }], clients: [{ name: 'Claude Code', share: 0.92 }, { name: 'Codex', share: 0.08 }],
    topup_history: [{ at: ago(9), amount: 20, source: 'payment' }, { at: ago(16), amount: 5, source: 'admin' }, { at: ago(24), amount: 1.5, source: 'affiliate' }, { at: ago(30), amount: 20, source: 'code' }],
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
    await expect(page.getByTestId('engagement-model')).toContainText('engagement-forecast-3')
    await expect(page.getByTestId('engagement-p7-11')).toHaveText('79%')
    // Every state and every group is counted, and nobody is counted twice.
    for (const room of ['engagement-distribution', 'engagement-segments']) {
      const counts = await page.getByTestId(room).locator('li strong').allInnerTexts()
      expect(counts).toHaveLength(7)
      expect(counts.reduce((total, count) => total + Number(count), 0)).toBe(customers.length)
    }
    await expect(page.getByTestId('engagement-concentration').locator('canvas')).toHaveCount(1)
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

    await page.getByTestId('engagement-filter-recall').click()
    await expect(page.getByText('quiet.since.november@example.test')).toBeVisible()
    await expect(page.getByText('steady.monthly@example.test')).toHaveCount(0)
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
    await expect(dialog.getByTestId('engagement-detail-stats').locator('> div')).toHaveCount(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    // The dialog fades in; the pictures are of the settled dialog, one of each view.
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath(`engagement-detail-${theme}-${locale}.png`) })
    const height = (await dialog.boundingBox())!.height
    for (const [index, view] of ['profile', 'money', 'indicators'].entries()) {
      await dialog.getByRole('tab').nth(index + 1).click()
      expect(await page.locator('.modal-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (page.viewportSize()!.width >= 768) expect(Math.abs((await dialog.boundingBox())!.height - height)).toBeLessThanOrEqual(1)
      await page.screenshot({ path: info.outputPath(`engagement-detail-${view}-${theme}-${locale}.png`) })
    }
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
    ...detail(11), history: [], models: null, clients: null, topup_history: null, peak_hours: null, drivers: null,
  } } }))
  await page.getByRole('button', { name: /runway.short@example.test/ }).click()
  await expect(page.getByTestId('engagement-detail')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1')
  await expect(page.getByTestId('engagement-detail').locator('canvas')).toHaveCount(2)
  const body = page.locator('.modal-body')
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  // All lower sections can be reached with the dialog's own scroll, including the indicators.
  await page.getByRole('tab', { name: 'Indicators' }).click()
  await expect(page.getByText('Activity level', { exact: true })).toBeVisible()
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
    ...overview, customers: [], summary: Object.fromEntries(Object.entries(overview.summary).map(([key, value]) => [key, typeof value === 'number' ? 0 : interval(0)])),
  } } }))
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByTestId('engagement-forecast-chart').locator('canvas')).toHaveCount(0)
  await expect(page.getByTestId('engagement-forecast-chart')).toContainText('Forecasts appear once')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  expect(errors).toEqual([])
})
