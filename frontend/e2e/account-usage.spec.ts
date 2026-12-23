import { gotoPortal, reloadPortal } from './page-readiness'
import { test, expect, type Page, type Request } from '@playwright/test'
import { prepare, settings, user, subscriptionFixtures, keyActivityFixture, latestUsageDate } from './fixtures'
import { assertPairedGeometry } from './paired-trend-geometry'

const ARTIFACT_ROOT = process.env.ART || 'test-results/dashboard-v2'
const SHOTS = `${ARTIFACT_ROOT}/shots`

type Harness = {
  requests: Request[]
  failRefresh: () => void
  useLowBalance: () => void
  usePaymentFallback: () => void
}

function assertWalletEvidenceQuery(request: Request) {
  const url = new URL(request.url())
  expect(request.method()).toBe('GET')
  expect(url.pathname).toBe('/api/v1/usage')
  expect(url.searchParams.get('billing_type')).toBe('0')
  expect(url.searchParams.get('page_size')).toBe('100')
  expect(url.searchParams.get('sort_by')).toBe('created_at')
  expect(url.searchParams.get('sort_order')).toBe('desc')
  const page = Number(url.searchParams.get('page'))
  expect(Number.isInteger(page) && page >= 1 && page <= 5).toBe(true)
  expect(url.searchParams.get('timezone')).toBeTruthy()
  const allowed = new Set(['page', 'page_size', 'billing_type', 'sort_by', 'sort_order', 'timezone'])
  expect([...url.searchParams.keys()].every(key => allowed.has(key))).toBe(true)
}

async function harness(page: Page, theme: 'light' | 'dark', locale: 'en' | 'zh' = 'en', withSubscriptions = false, publicSettingsOverrides: Record<string, unknown> = {}): Promise<Harness> {
  const requests: Request[] = []
  let fail = false
  let lowBalance = false
  let paymentFallback = false
  page.on('request', request => requests.push(request))
  await prepare(page, theme, true, 'user', locale, withSubscriptions ? subscriptionFixtures : [], {}, publicSettingsOverrides)

  // These handlers intentionally only alter the shared fixture's state. All
  // normal dashboard payloads continue through prepare()'s populated fixture.
  await page.route('**/api/v1/user/profile**', async route => {
    if (fail) return route.fulfill({ status: 503, json: { code: 1, message: 'fixture unavailable' } })
    if (lowBalance) return route.fulfill({ json: { code: 0, data: { ...user, balance: 20, frozen_balance: 10, balance_notify_threshold: 30 } } })
    return route.fallback()
  })
  await page.route('**/api/v1/auth/me**', async route => {
    if (fail) return route.fulfill({ status: 503, json: { code: 1, message: 'fixture unavailable' } })
    if (lowBalance) return route.fulfill({ json: { code: 0, data: { ...user, balance: 20, frozen_balance: 10, balance_notify_threshold: 30 } } })
    return route.fallback()
  })
  await page.route('**/api/v1/settings/public**', async route => {
    if (paymentFallback) return route.fulfill({ json: { code: 0, data: { ...settings, payment_enabled: false } } })
    return route.fallback()
  })
  await page.route('**/api/v1/currency', route => route.fulfill({ json: { cnyPerUsd: 7, source: 'fixture', rateDate: '2026-10-31', updatedAt: '2026-10-31T00:00:00Z', nextRefreshAt: '2026-12-31T00:00:00Z' } }))
  await page.route('**/api/v1/usage**', async route => {
    if (fail) return route.fulfill({ status: 503, json: { code: 1, message: 'fixture unavailable' } })
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/usage' && url.searchParams.get('billing_type') === '0') {
      // Wallet evidence is independent of analytics. Empty ledger rows must not
      // affect the populated server aggregates used by expenses and active windows.
      return route.fulfill({ json: { code: 0, data: { items: [], total: 0, page: Number(url.searchParams.get('page')), page_size: 100, pages: 1, total_pages: 1 } } })
    }
    return route.fallback()
  })

  return {
    requests,
    failRefresh: () => { fail = true },
    useLowBalance: () => { lowBalance = true },
    usePaymentFallback: () => { paymentFallback = true },
  }
}

function assertBoundary(page: Page, requests: Request[]) {
  const apiRequests = requests.filter(request => new URL(request.url()).pathname.includes('/api/v1/'))
  expect(apiRequests.filter(request => new URL(request.url()).pathname.includes('/api/v1/admin/'))).toEqual([])
  for (const request of apiRequests) {
    const url = new URL(request.url())
    expect(url.searchParams.has('user_id')).toBe(false)
    const body = request.postData()
    if (!body) continue
    expect(body).not.toMatch(/(?:^|["'&])user_id(?:["'=&#]|$)/i)
    try {
      const parsed = JSON.parse(body) as unknown
      const containsUserId = (value: unknown): boolean => {
        if (!value || typeof value !== 'object') return false
        if (Array.isArray(value)) return value.some(containsUserId)
        return Object.entries(value as Record<string, unknown>).some(([key, child]) => key === 'user_id' || containsUserId(child))
      }
      expect(containsUserId(parsed)).toBe(false)
    } catch {
      // Non-JSON bodies are covered by the key-name assertion above.
    }
  }
}

async function assertRenderedBoundary(page: Page) {
  const body = (await page.locator('body').innerText()).toLowerCase()
  expect(body).not.toMatch(/(?:^|[^a-z])(?:total_|today_)?account_cost(?:[^a-z]|$)/)
  expect(body).not.toContain('upstream cost')
  expect(body).not.toContain('upstream billing')
}

async function waitForChartsSettled(page: Page) {
  // Chart.js animation is disabled by the dashboard, but wait for every canvas
  // to be painted before taking a full-page capture (including dark mode).
  await page.waitForFunction(() => {
    const canvases = Array.from(document.querySelectorAll('canvas')) as HTMLCanvasElement[]
    return canvases.length > 0 && canvases.every((canvas) => {
      const chart = (canvas as HTMLCanvasElement & { __chart?: { isAnimating?: () => boolean } }).__chart
      if (chart?.isAnimating?.()) return false
      const context = canvas.getContext('2d')
      if (!context || canvas.width === 0 || canvas.height === 0) return false
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] !== 0 || pixels[index + 1] !== 0 || pixels[index + 2] !== 0 || pixels[index + 3] !== 0) return true
      }
      return false
    })
  })
  await page.waitForTimeout(250)
}

async function captureFullPage(page: Page, path: string) {
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }))
  await waitForChartsSettled(page)
  await page.screenshot({ path, fullPage: true, scale: 'css' })
}

async function assertActualCostVisible(page: Page, projectName: string) {
  const drilldown = page.getByTestId('account-key-drilldown')
  const daily = page.getByTestId('key-daily-usage')
  const drilldownBox = await drilldown.boundingBox()
  expect(drilldownBox).not.toBeNull()
  if (projectName === 'desktop') {
    const actualHeader = daily.locator('table thead th').last()
    const actualCell = daily.locator('table tbody tr').first().locator('td').last()
    await expect(actualHeader).toBeVisible()
    await expect(actualCell).toBeVisible()
    for (const target of [actualHeader, actualCell]) {
      const box = await target.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x).toBeGreaterThanOrEqual(drilldownBox!.x - 1)
      expect(box!.y).toBeGreaterThanOrEqual(drilldownBox!.y - 1)
      expect(box!.x + box!.width).toBeLessThanOrEqual(drilldownBox!.x + drilldownBox!.width + 1)
      expect(box!.y + box!.height).toBeLessThanOrEqual(drilldownBox!.y + drilldownBox!.height + 1)
    }
    return
  }

  const mobileDaily = daily.locator('.md\\:hidden').first()
  const actualLabel = mobileDaily.locator('dt').filter({ hasText: /^Actual$/ }).first()
  const actualValue = actualLabel.locator('xpath=following-sibling::dd[1]')
  await expect(actualLabel).toBeVisible()
  await expect(actualValue).toBeVisible()
  for (const target of [actualLabel, actualValue]) {
    const box = await target.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(drilldownBox!.x - 1)
    expect(box!.y).toBeGreaterThanOrEqual(drilldownBox!.y - 1)
    expect(box!.x + box!.width).toBeLessThanOrEqual(drilldownBox!.x + drilldownBox!.width + 1)
    expect(box!.y + box!.height).toBeLessThanOrEqual(drilldownBox!.y + drilldownBox!.height + 1)
  }
}

async function assertGroupDonutPainted(page: Page) {
  const painted = await page.getByTestId('account-insights-charts').locator('.account-group-distribution canvas').evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) return false
    const context = canvas.getContext('2d')
    if (!context) return false
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] > 0 && (pixels[index] > 10 || pixels[index + 1] > 10 || pixels[index + 2] > 10)) painted += 1
    }
    return painted > Math.max(40, pixels.length / 4_000)
  })
  expect(painted).toBe(true)
}

async function assertRecentErrorsLayout(page: Page) {
  const card = page.getByTestId('account-errors')
  const cardBox = await card.boundingBox()
  expect(cardBox).not.toBeNull()
  const headers = card.locator('table thead th:visible')
  const expectedLabels = ['Time', 'Model', 'Endpoint', 'Status', 'Category', 'Key', 'Message']
  await expect(headers).toHaveCount(expectedLabels.length)
  const headerBoxes: Record<string, { x: number; y: number; width: number; height: number }> = {}
  for (let index = 0; index < expectedLabels.length; index += 1) {
    const header = headers.nth(index)
    await expect(header).toHaveText(expectedLabels[index])
    const box = await header.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(cardBox!.x - 1)
    expect(box!.y).toBeGreaterThanOrEqual(cardBox!.y - 1)
    expect(box!.x + box!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1)
    expect(box!.y + box!.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height + 1)
    headerBoxes[expectedLabels[index]] = box!
  }
  const messageCell = card.locator('table tbody tr:visible').first().locator('td').nth(expectedLabels.indexOf('Message'))
  await expect(messageCell).toBeVisible()
  const messageBox = await messageCell.boundingBox()
  expect(messageBox).not.toBeNull()
  expect(messageBox!.x).toBeGreaterThanOrEqual(cardBox!.x - 1)
  expect(messageBox!.y).toBeGreaterThanOrEqual(cardBox!.y - 1)
  expect(messageBox!.x + messageBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1)
  expect(messageBox!.y + messageBox!.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height + 1)
  const status = headerBoxes.Status
  const category = headerBoxes.Category
  expect(status.x + status.width <= category.x + 1 || category.x + category.width <= status.x + 1).toBe(true)
}

async function openDashboard(page: Page, theme: 'light' | 'dark') {
  const fixture = await harness(page, theme)
  await gotoPortal(page, '/dashboard')
  await expect(page.getByTestId('account-usage-page')).toBeVisible()
  await expect(page.getByTestId('account-insights-stats')).toBeVisible()
  // Dashboard charts intentionally disable animation in the component options, but
  // this also makes screenshot capture deterministic if a chart library defaults
  // to an animated transition in a future upgrade.
  await page.evaluate(() => {
    const chart = (window as Window & { Chart?: { defaults?: { animation?: unknown } } }).Chart
    if (chart?.defaults) chart.defaults.animation = false
  })
  await expect(page.locator('[data-testid="account-spending-trend"] canvas')).toBeVisible()
  await waitForChartsSettled(page)
  return fixture
}

async function assertPrecisionLayout(page: Page, desktop: boolean) {
  const overview = page.getByTestId('account-overview')
  await expect(overview.getByTestId('balance-card')).toHaveCount(1)
  await expect(overview.locator('.account-figures .account-metric')).toHaveCount(4)
  const controls = page.getByTestId('account-controls')
  await expect(controls.locator('[data-testid="date-range-card"], [data-testid="refresh-settings-card"]')).toHaveCount(2)
  await expect(controls.locator('#account-range-preset button')).toHaveCount(7)
  await expect(controls.locator('#account-refresh-interval button')).toHaveCount(5)
  const layoutIssues = await controls.locator('.account-control').evaluateAll(panels => {
    const issues: string[] = []
    for (const panel of panels) {
      const label = panel.querySelector('.account-control-label')!.getBoundingClientRect()
      const buttons = panel.querySelector('.ag-segmented')!.getBoundingClientRect()
      const caption = panel.querySelector('.account-control-caption')?.getBoundingClientRect()
      if (innerWidth < 1280 && caption && (label.right > caption.left + 1 || caption.bottom > buttons.top + 1)) {
        issues.push('Time zone or countdown overlaps the controls')
      }
      for (const el of panel.querySelectorAll('button, .account-control-caption')) {
        if (el.scrollWidth > el.clientWidth + 1) issues.push(el.textContent || 'Clipped control')
      }
    }
    return issues
  })
  expect(layoutIssues).toEqual([])
  await expect(page.getByTestId('account-usage-page').locator('h1')).toHaveCount(0)
  await expect(page.getByTestId('balance-card').locator('meter')).toHaveCount(0)
  await expect(page.getByTestId('balance-card')).not.toContainText('Frozen')
  await expect(page.getByTestId('health-card')).toHaveCount(0)
  await expect(page.getByTestId('health-chip')).toHaveCount(0)
  await expect(page.getByTestId('account-consistency').locator('.account-consistency-metrics > dl.account-metric')).toHaveCount(8)
  const trends = page.getByTestId('account-trends')
  await expect(trends.getByTestId('account-spending-trend')).toBeVisible()
  await expect(trends.getByTestId('account-token-trend')).toBeVisible()
  await expect(trends.locator('.card')).toHaveCount(0)
  await assertPairedGeometry(page)
  if (desktop) {
    // The four live figures are four equal ruled rows beside the balance (owner, 6 December: the 2 × 2 tiles were
    // "严重失衡"): labels on one start line, figures on one end line, each figure on its own row's middle.
    const positions = await overview.locator('.account-figures .account-metric').evaluateAll(cards => cards.map(card => {
      const box = card.getBoundingClientRect()
      const label = card.querySelector('.account-metric-label')!.getBoundingClientRect()
      const value = card.querySelector('.account-metric-value')!.getBoundingClientRect()
      return { label: label.left, value: value.right, height: box.height, middle: Math.abs((value.top + value.bottom) / 2 - (box.top + box.bottom) / 2) }
    }))
    for (const row of positions) {
      expect(Math.abs(row.label - positions[0].label)).toBeLessThanOrEqual(1)
      expect(Math.abs(row.value - positions[0].value)).toBeLessThanOrEqual(1)
      expect(Math.abs(row.height - positions[0].height)).toBeLessThanOrEqual(1)
      expect(row.middle).toBeLessThanOrEqual(2)
    }
    // Golden section: the balance takes about 61.8% of the overview and matches the figures' height.
    const hero = (await page.getByTestId('balance-card').boundingBox())!
    const figures = (await overview.locator('.account-figures').boundingBox())!
    expect(hero.width / (hero.width + figures.width)).toBeGreaterThan(0.59)
    expect(hero.width / (hero.width + figures.width)).toBeLessThan(0.64)
    expect(Math.abs(hero.height - figures.height)).toBeLessThanOrEqual(1)
    const left = (await trends.boundingBox())!
    const right = (await page.locator('.account-models').boundingBox())!
    expect(right.x).toBeGreaterThan(left.x + left.width)
    expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(left.y + left.height - right.y - right.height)).toBeLessThanOrEqual(1)
    const alignment = await page.getByTestId('account-key-ranking').locator('table').evaluate(table => [2, 3, 4, 5].map(index => ({ header: getComputedStyle(table.querySelectorAll('thead th')[index]).textAlign, cell: getComputedStyle(table.querySelectorAll('tbody tr')[0].children[index]).textAlign })))
    for (const column of alignment) expect(column).toEqual({ header: 'right', cell: 'right' })
    // The key figures are consecutive rows of one column: one start line, one width, the second under the first.
    const a = (await page.getByTestId('active-keys-card').boundingBox())!
    const b = (await page.getByTestId('total-keys-card').boundingBox())!
    expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1)
    expect(b.y).toBeGreaterThan(a.y + a.height - 2)
    // Both segmented controls sit on one line of the control bar.
    const controlTops = await page.locator('#account-range-preset, #account-refresh-interval').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top))
    expect(Math.abs(controlTops[0] - controlTops[1])).toBeLessThanOrEqual(1)
  }
  // Every figure fits its own column (owner, 6 December: "1,181,869,809 30" read as one number).
  const clipped = await page.locator('.account-metric-value').evaluateAll(values => values.filter(value => value.scrollWidth > value.clientWidth + 1).map(value => value.textContent))
  expect(clipped).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} populated dashboard matrix and boundary`, async ({ page }, info) => {
    const fixture = await openDashboard(page, theme)
    await expect(page.getByTestId('account-balance')).toHaveText('¥700.00')
    await expect(page.getByTestId('account-stat-grid').getByText('10.50K')).toBeVisible()
    await expect(page.getByTestId('account-stat-grid')).toContainText('380ms')
    await expect(page.getByTestId('account-spending-trend').locator('canvas')).toBeVisible()
    await expect(page.getByTestId('account-insights-charts')).toContainText('Model Distribution')
    await expect(page.getByTestId('account-insights-charts')).toContainText('Group Usage Distribution')
    await expect(page.getByTestId('quota-bars')).toContainText('85%')
    await expect(page.getByTestId('account-key-ranking')).toContainText('Example key')
    await expect(page.getByTestId('account-errors')).toContainText('Rate limit example')
    if (info.project.name === 'desktop') await assertRecentErrorsLayout(page)
    await assertPrecisionLayout(page, info.project.name === 'desktop')
    const presets = page.locator('#account-range-preset')
    await expect(presets).toHaveAttribute('data-value', '7d')
    const presetValues = ['today', '7d', 'thisWeek', 'lastWeek', 'thisMonth', '30d']
    for (const value of presetValues) {
      await presets.locator(`[data-preset="${value}"]`).click()
      await expect(presets).toHaveAttribute('data-value', value)
      await expect(presets.locator(`[data-preset="${value}"]`)).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(presets).toHaveAttribute('data-value', '30d')
    await expect(page.locator('html')).toHaveClass(/dark/).catch(() => { if (theme === 'dark') throw new Error('dark theme was not applied') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    await assertRenderedBoundary(page)
    assertBoundary(page, fixture.requests)
    const shotName = `polish-${info.project.name}-${theme}.png`
    await captureFullPage(page, `${SHOTS}/${shotName}`)
    if (theme === 'dark') await assertGroupDonutPainted(page)
  })
}

test('subscription allowances share header and dashboard values without adding quota counters to expenses', async ({ page }, info) => {
  const fixture = await harness(page, 'light', 'en', true)
  await gotoPortal(page, '/dashboard')
  const panel = page.getByTestId('dashboard-subscriptions')
  const mini = page.getByTestId('subscription-mini')
  await expect(panel).toBeVisible()
  await expect(mini).toBeVisible()
  await expect(mini).toContainText('Studio subscription')
  await expect(mini).toContainText('¥210.00')
  await expect(panel.locator('[data-plan-id="101"] [data-period="weekly"]')).toContainText('¥210.00')
  await expect(panel.locator('[data-period="daily"], [data-period="monthly"]')).toHaveCount(0)
  await expect(panel.locator('[data-plan-id="102"]')).toContainText('Unlimited')
  await expect(page.getByTestId('account-stat-grid')).toContainText('¥21.00')
  await expect(page.getByTestId('account-spending-trend')).toContainText('¥21.00')
  for (const request of fixture.requests.filter(request => new URL(request.url()).pathname.includes('/usage'))) {
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/usage') assertWalletEvidenceQuery(request)
    else expect(url.searchParams.has('billing_type')).toBe(false)
  }
  await mini.getByRole('button').first().click()
  const details = page.locator('#header-subscription-details[role="dialog"]')
  await expect(details).toBeVisible()
  await expect(details).toContainText('Research subscription')
  await page.keyboard.press('Escape')
  await expect(details).not.toBeVisible()
  await captureFullPage(page, `${SHOTS}/polish-${info.project.name}-subscriptions.png`)
  await page.getByTestId('account-key-ranking').getByRole('button', { name: 'Open details' }).first().click()
  await expect(page.getByTestId('account-key-drilldown')).toBeVisible()
  await assertPrecisionLayout(page, info.project.name === 'desktop')
  assertBoundary(page, fixture.requests)
})

test('Chinese dashboard removes redundant copy and fits intermediate widths', async ({ page }, info) => {
  const fixture = await harness(page, 'dark', 'zh', true)
  await gotoPortal(page, '/dashboard')
  await expect(page.getByTestId('active-keys-card')).toContainText('活跃密钥')
  await expect(page.getByTestId('total-keys-card')).toContainText('密钥总数')
  await expect(page.getByTestId('account-usage-page')).not.toContainText('仅显示你的账户')
  await expect(page.getByTestId('account-usage-page')).not.toContainText('需要关注')
  await expect(page.getByTestId('account-consistency')).toContainText('近7天调用')
  await expect(page.getByTestId('subscription-mini')).toContainText('每周 剩余 ¥210.00')
  await expect(page.getByTestId('dashboard-subscriptions').locator('[data-period="daily"], [data-period="monthly"]')).toHaveCount(0)
  await assertPrecisionLayout(page, info.project.name === 'desktop')
  await captureFullPage(page, `${SHOTS}/polish-${info.project.name}-zh.png`)
  await page.screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-overview.png`, scale: 'css' })
  await page.getByTestId('account-chart-columns').screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-charts.png`, scale: 'css' })
  await page.getByTestId('account-consistency').screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-consistency.png`, scale: 'css' })
  if (info.project.name === 'desktop') {
    for (const width of [1024, 768, 720]) {
      // 720 CSS px also covers the reflow width of a 1440px viewport at 200% zoom.
      await page.setViewportSize({ width, height: 1000 })
      await assertPrecisionLayout(page, false)
    }
  }
  assertBoundary(page, fixture.requests)
})

test('figures at production scale are shortened and stay apart', async ({ page }, info) => {
  // Owner, 6 December 2026: "1,181,869,809" ran into the next figure ("30") in the rolling 30-day summary.
  await harness(page, 'light')
  await page.route('**/api/v1/usage/stats**', route => route.fulfill({ json: { code: 0, data: {
    total_requests: 19026, total_input_tokens: 180000000, total_output_tokens: 21869809, total_cache_tokens: 980000000,
    total_cache_creation_tokens: 30000000, total_cache_read_tokens: 950000000, total_tokens: 1181869809,
    total_cost: 160.5, total_actual_cost: 139.27, average_duration_ms: 4200,
  } } }))
  await gotoPortal(page, '/dashboard')
  const rolling = page.getByTestId('rolling-30d')
  await expect(rolling).toContainText('19.03K')
  await expect(rolling).toContainText('1.18B')
  await expect(rolling).not.toContainText('1,181,869,809')
  await expect(rolling.locator('.account-metric-value', { hasText: '1.18B' })).toHaveAttribute('title', /1,181,869,809/)
  const boxes = await rolling.locator('.account-metric-value').evaluateAll(values => values.map(value => {
    const range = document.createRange()
    range.selectNodeContents(value)
    const text = range.getBoundingClientRect()
    return { left: text.left, right: text.right, top: text.top, clipped: value.scrollWidth > value.clientWidth + 1 }
  }))
  for (const box of boxes) expect(box.clipped).toBe(false)
  // Figures on one line keep at least the column gap between them.
  for (let index = 1; index < boxes.length; index++) {
    if (Math.abs(boxes[index].top - boxes[index - 1].top) < 2) expect(boxes[index].left - boxes[index - 1].right).toBeGreaterThanOrEqual(16)
  }
  await rolling.screenshot({ path: `${SHOTS}/figures-scale-${info.project.name}.png` })
})

test('refresh selector persists all five values and pauses while hidden', async ({ page }) => {
  const fixture = await openDashboard(page, 'light')
  const refresh = page.locator('#account-refresh-interval')
  for (const value of ['0', '30', '60', '300', '900']) {
    await refresh.locator(`[data-seconds="${value}"]`).click()
    await expect(refresh).toHaveAttribute('data-value', value)
  }
  await refresh.locator('[data-seconds="300"]').click()
  await expect(page.locator('[data-testid="refresh-control"]')).toContainText('Next refresh')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.locator('[data-testid="refresh-control"]')).toContainText('Paused while hidden')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.locator('[data-testid="refresh-control"]')).toContainText('Next refresh')
  await reloadPortal(page)
  await expect(refresh).toHaveAttribute('data-value', '300')
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
})

test('key ranking sort and drill-down expose daily and model data', async ({ page }, info) => {
  const fixture = await openDashboard(page, 'dark')
  const ranking = page.getByTestId('account-key-ranking')
  if (info.project.name === 'phone') await ranking.getByRole('button', { name: 'Open details' }).first().click()
  else await ranking.getByRole('button', { name: 'Calls' }).click()
  await expect(page.getByTestId('account-key-ranking')).toContainText('Example key')
  if (info.project.name !== 'phone') await ranking.getByRole('button', { name: 'Range cost' }).click()
  await ranking.getByRole('button', { name: 'Open details' }).first().click()
  await expect(page.getByTestId('account-key-drilldown')).toBeVisible()
  await expect(page.getByTestId('key-daily-usage')).toContainText(latestUsageDate)
  await expect(page.getByTestId('key-model-split')).toContainText('fixture-model')
  await assertActualCostVisible(page, info.project.name)
  if (info.project.name === 'phone') {
    expect(await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollWidth <= window.innerWidth)).toBe(true)
  }
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
  await captureFullPage(page, `${SHOTS}/${info.project.name === 'desktop' ? 'r9-key-drilldown.png' : 'r9-phone-key-drilldown.png'}`)
})

test('active windows use complete server aggregates without raw log scans', async ({ page }) => {
  const fixture = await openDashboard(page, 'light')
  const active = page.getByTestId('account-active-now')
  for (const label of ['60 minutes', '12 hours', '24 hours']) {
    await active.getByRole('tab', { name: label }).click()
    await expect(active.getByRole('tab', { name: label })).toHaveAttribute('aria-selected', 'true')
  }
  await expect(page.getByTestId('account-consistency')).toContainText('Active days')
  await expect(page.getByTestId('account-consistency')).not.toContainText('No data')
  const complete = keyActivityFixture()
  complete.keys[0].requests = 6001
  complete.active_windows.forEach(window => { window.requests = 6001; window.rpm = 6001 / (window.id === '60m' ? 60 : window.id === '12h' ? 720 : 1440) })
  await page.route('**/api/v1/usage/dashboard/snapshot-v2**', route => route.fulfill({ json: { code: 0, data: { trend: [], models: [], groups: [], key_activity_status: 'available', key_activity: complete } } }))
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByTestId('account-key-ranking')).toContainText('6001')
  await expect(active).toContainText('6,001')
  await expect(page.getByTestId('account-usage-page')).not.toContainText('5,000')
  for (const request of fixture.requests.filter(request => new URL(request.url()).pathname === '/api/v1/usage')) {
    assertWalletEvidenceQuery(request)
  }
  expect(fixture.requests.filter(request => new URL(request.url()).pathname.endsWith('/api-keys-usage'))).toHaveLength(0)
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
})

test('recent errors supports populated, detail request, and empty states', async ({ page }) => {
  const fixture = await openDashboard(page, 'light')
  await expect(page.getByTestId('account-errors')).toContainText('Rate limit example')
  const errorRow = page.getByTestId('account-errors').locator('article:visible, tbody tr:visible').first()
  await expect(errorRow).toBeVisible()
  await errorRow.click()
  await expect.poll(() => fixture.requests.some(request => new URL(request.url()).pathname.endsWith('/usage/errors/10'))).toBe(true)
  await expect(page.getByTestId('account-error-detail')).toBeVisible()
  await page.route('**/api/v1/usage/errors**', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/usage/errors')) {
      await route.fulfill({ json: { code: 0, data: { items: [], total: 0, page: 1, page_size: 10, pages: 1, total_pages: 1 } } })
    } else await route.fallback()
  })
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
  await expect(page.getByTestId('account-usage-page')).toHaveAttribute('aria-busy', 'false')
  const errorRequestsBeforeRefresh = fixture.requests.filter(request => new URL(request.url()).pathname.endsWith('/usage/errors')).length
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect.poll(() => fixture.requests.filter(request => new URL(request.url()).pathname.endsWith('/usage/errors')).length).toBeGreaterThan(errorRequestsBeforeRefresh)
  await expect(page.getByTestId('account-errors')).toContainText('No recent errors')
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
})

test('CSV export has BOM, headers, escaping, and no secret values', async ({ page }) => {
  const fixture = await openDashboard(page, 'light')
  const downloadPromise = page.waitForEvent('download')
  await page.getByTestId('account-key-ranking').getByRole('button', { name: 'Export CSV' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^account-usage-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/)
  const stream = await download.createReadStream()
  expect(stream).not.toBeNull()
  const chunks: Buffer[] = []
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk))
  const csv = Buffer.concat(chunks).toString('utf8')
  expect(csv.startsWith('\ufeffsection,range_start')).toBe(true)
  expect(csv).toContain('"fixture-model,with-comma"')
  expect(csv).not.toContain('secret-must-not-render')
  expect(csv).not.toContain('secret-two')
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
})

test('low balance uses purchase and redeem fallback, with an independent screenshot', async ({ page, browser }, info) => {
  const fixture = await harness(page, 'light')
  fixture.useLowBalance()
  await gotoPortal(page, '/dashboard')
  await expect(page.getByTestId('balance-warning')).toBeVisible()
  await expect(page.getByTestId('account-balance')).toHaveText('¥140.00')
  if (info.project.name === 'desktop') await captureFullPage(page, `${SHOTS}/r9-low-balance.png`)
  await page.getByTestId('service-top-up').click()
  await expect(page).toHaveURL(/\/purchase\?tab=recharge$/)
  await page.goBack({ waitUntil: 'domcontentloaded' })
  const fallbackPage = await browser.newPage()
  const fallback = await harness(fallbackPage, 'light', 'en', false, { payment_enabled: false })
  fallback.useLowBalance()
  await fallbackPage.route('**/api/v1/settings/public**', route => route.fulfill({ json: { code: 0, data: { ...settings, payment_enabled: false } } }))
  // Ordinary users use the non-admin payment config wrapper. Keep this route
  // scoped to the exact endpoint so the boundary assertion proves no admin
  // payment config request is needed for the fallback path.
  await fallbackPage.route('**/api/v1/payment/config**', route => route.fulfill({ json: { code: 0, data: { enabled: false, payment_enabled: false } } }))
  // prepare() leaves a storage seed document. Reload the actual dashboard.
  await gotoPortal(fallbackPage, '/dashboard')
  await reloadPortal(fallbackPage)
  await fallbackPage.getByTestId('service-top-up').click()
  await expect(fallbackPage).toHaveURL(/\/redeem$/)
  await assertRenderedBoundary(fallbackPage)
  assertBoundary(page, [...fixture.requests, ...fallback.requests])
  await fallbackPage.close()
})

test('failed refresh keeps the last good snapshot and account switch cannot show stale account data', async ({ page }) => {
  const fixture = await openDashboard(page, 'light')
  await expect(page.getByTestId('account-balance')).toHaveText('¥700.00')
  fixture.failRefresh()
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  // Section spinners are status regions too while a refresh is in flight; look for the snapshot notice itself.
  await expect(page.getByRole('status').filter({ hasText: 'last successful snapshot' })).toBeVisible()
  await expect(page.getByTestId('account-balance')).toHaveText('¥700.00')
  await expect(page.locator('body')).not.toContainText('Other account')
  await assertRenderedBoundary(page)
  assertBoundary(page, fixture.requests)
})

test('dashboard requires a signed-in account', async ({ page }) => {
  await prepare(page, 'light', false)
  await gotoPortal(page, '/dashboard', false)
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByTestId('account-usage-page')).toHaveCount(0)
  assertBoundary(page, [])
})
