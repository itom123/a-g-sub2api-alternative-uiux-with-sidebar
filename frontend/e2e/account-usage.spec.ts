import { gotoPortal, reloadPortal } from './page-readiness'
import { test, expect, type Page, type Request } from '@playwright/test'
import { prepare, settings, user, subscriptionFixtures, keyActivityFixture, latestUsageDate } from './fixtures'
import { assertPairedGeometry } from './paired-trend-geometry'
import { choose, offers, openView } from './account-page'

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

  // On a phone a day is a card: its cost stands in the corner, and its name is read out.
  const actual = daily.locator('.data-card').first().locator('[data-field="actual_cost"]')
  await expect(actual.locator('.data-card-label')).toHaveText('Actual')
  const actualValue = actual.locator('.data-card-value')
  await expect(actualValue).toBeVisible()
  await expect(actualValue).toHaveText(/^¥\d/)
  const box = await actualValue.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(drilldownBox!.x - 1)
  expect(box!.y).toBeGreaterThanOrEqual(drilldownBox!.y - 1)
  expect(box!.x + box!.width).toBeLessThanOrEqual(drilldownBox!.x + drilldownBox!.width + 1)
  expect(box!.y + box!.height).toBeLessThanOrEqual(drilldownBox!.y + drilldownBox!.height + 1)
}

/** The shares are bars now, not a donut (owner, 6 December: the donut left "大量视觉空间浪费"): each is as long as its share
 * says, and stands out from the ground it lies on, on black as on paper. */
async function assertSharesPainted(page: Page) {
  const bars = await page.getByTestId('explorer-rows').locator('li').evaluateAll(rows => rows.map(row => {
    const track = row.querySelector<HTMLElement>('.account-explorer-bar')!
    const bar = track.querySelector<HTMLElement>('i')!
    return {
      share: parseFloat(row.querySelector('.account-explorer-share')!.textContent!),
      drawn: bar.getBoundingClientRect().width / track.clientWidth * 100,
      colour: getComputedStyle(bar).backgroundColor,
      ground: getComputedStyle(document.body).backgroundColor,
      height: bar.getBoundingClientRect().height,
    }
  }))
  expect(bars.length).toBeGreaterThan(0)
  for (const bar of bars) {
    expect(Math.abs(bar.drawn - bar.share)).toBeLessThanOrEqual(1)
    expect(bar.height).toBeGreaterThanOrEqual(8)
    expect(bar.colour).not.toBe(bar.ground)
    expect(bar.colour).not.toBe('rgba(0, 0, 0, 0)')
  }
}

async function assertRecentErrorsLayout(page: Page) {
  const card = page.getByTestId('account-errors')
  const cardBox = await card.boundingBox()
  expect(cardBox).not.toBeNull()
  const headers = card.locator('table thead th:visible')
  const expectedLabels = ['Model', 'Endpoint', 'API key', 'Category', 'Status code', 'Message', 'Time']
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
  const status = headerBoxes['Status code']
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

/** The page is one frame cut into equal rooms (owner, 23 December 2026: equal rooms on one axis; the golden sections and the
 * ruled rows of 6 December gave way to them). What was measured then is measured on the new rooms: neighbours share their
 * lines and their size, a figure stands on its room's axis, nothing is cut and nothing touches. */
async function assertPrecisionLayout(page: Page, desktop: boolean) {
  const frame = page.getByTestId('account-insights-stats')
  const star = frame.getByTestId('balance-card')
  await expect(star).toHaveCount(1)
  const figures = frame.getByTestId('primary-metrics').locator(':scope > div')
  await expect(figures).toHaveCount(4)
  const controls = page.getByTestId('account-controls')
  const range = page.locator('#account-range-preset')
  const refresh = page.locator('#account-refresh-interval')
  await expect(controls.locator('.select-trigger')).toHaveCount(2)
  expect(await offers(page, range)).toBe(7)
  expect(await offers(page, refresh)).toBe(5)
  // The time zone and the countdown are said by the two choices themselves, so nothing can lie over them.
  await expect(page.getByTestId('date-presets')).toHaveAttribute('title', /\S/)
  const layoutIssues = await controls.locator('.ag-title-side').evaluateAll(sides => {
    const issues: string[] = []
    for (const side of sides) {
      const parts = [...side.querySelectorAll<HTMLElement>('.ag-fill-mark, .ag-refresh, .select-value, .select-icon')]
        .map(part => ({ name: String(part.getAttribute('class')), box: part.getBoundingClientRect() })).sort((a, b) => a.box.left - b.box.left)
      if (parts.length !== 3) issues.push(`${parts.length} parts in a control`)
      parts.slice(1).forEach((part, index) => { if (part.box.left < parts[index].box.right - 1) issues.push(`${parts[index].name} touches ${part.name}`) })
      const value = side.querySelector('.select-value')!
      if (value.scrollWidth > value.clientWidth + 1) issues.push(value.textContent || 'Clipped control')
    }
    return issues
  })
  expect(layoutIssues).toEqual([])
  await expect(page.getByTestId('account-usage-page').locator('h1')).toHaveCount(0)
  await expect(star.locator('meter')).toHaveCount(0)
  await expect(star).not.toContainText('Frozen')
  await expect(page.getByTestId('health-card')).toHaveCount(0)
  await expect(page.getByTestId('health-chip')).toHaveCount(0)
  await openView(page, 'activity')
  await expect(page.getByTestId('account-consistency').locator('.account-consistency-metrics > div')).toHaveCount(8)
  const cut = (scope: Page) => scope.locator('.ag-figures dd, .account-hero-figure, .account-bar-value').evaluateAll(values => values.filter(value => value.clientWidth && value.scrollWidth > value.clientWidth + 1).map(value => value.textContent))
  expect(await cut(page)).toEqual([])
  // One plot under the other: a day stands at the same place in both, although a tab lies between them.
  await openView(page, 'tokens')
  await expect(page.getByTestId('account-spending-trend')).toBeVisible()
  await expect(page.getByTestId('account-token-trend')).toBeVisible()
  await expect(page.getByTestId('account-insights-charts').locator('.card')).toHaveCount(0)
  await assertPairedGeometry(page)
  await openView(page, 'keys')
  if (desktop) {
    const words = (selector: string) => page.locator(selector).evaluateAll(elements => elements.map(element => {
      const text = document.createRange()
      text.selectNodeContents(element)
      const box = text.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, centre: (box.left + box.right) / 2 }
    }))
    // The four figures of the range: four equal rooms in one row, names on one line, figures on one line, each on its axis.
    const rooms = await figures.evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(); return { top: box.top, width: box.width, height: box.height, centre: (box.left + box.right) / 2 } }))
    const names = await words('[data-testid="primary-metrics"] dt')
    const values = await words('[data-testid="primary-metrics"] dd')
    rooms.forEach((room, index) => {
      expect(Math.abs(room.top - rooms[0].top)).toBeLessThanOrEqual(1)
      expect(Math.abs(room.width - rooms[0].width)).toBeLessThanOrEqual(1)
      expect(Math.abs(room.height - rooms[0].height)).toBeLessThanOrEqual(1)
      expect(Math.abs(names[index].top - names[0].top)).toBeLessThanOrEqual(1)
      expect(Math.abs(values[index].top - values[0].top)).toBeLessThanOrEqual(1)
      expect(Math.abs(names[index].centre - room.centre)).toBeLessThanOrEqual(2)
      expect(Math.abs(values[index].centre - room.centre)).toBeLessThanOrEqual(2)
    })
    // The star takes the frame from wall to wall, and the balance stands on the frame's axis.
    const page_ = (await frame.boundingBox())!
    const hero = (await star.boundingBox())!
    expect(Math.abs(hero.width - page_.width)).toBeLessThanOrEqual(2)
    const [balance] = await words('[data-testid="account-balance"]')
    expect(Math.abs(balance.centre - page_.x - page_.width / 2)).toBeLessThanOrEqual(1)
    // When it was spent, beside where it went: two halves with one top and one floor.
    const left = (await page.getByTestId('account-spending-trend').boundingBox())!
    const right = (await page.getByTestId('spend-explorer').boundingBox())!
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width)
    expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(left.y + left.height - right.y - right.height)).toBeLessThanOrEqual(1)
    // A figure of the keys stands under the word that names it, column by column.
    for (const column of [2, 3, 4, 5, 6]) {
      const [head] = await words(`[data-testid="account-key-ranking"] thead th:nth-child(${column}) span`)
      const [cell] = await words(`[data-testid="account-key-ranking"] tbody tr:first-child > td:nth-child(${column}) > *`)
      expect(Math.abs(head.centre - cell.centre), `column ${column}`).toBeLessThanOrEqual(2)
    }
    // The two counts of the keys close the table on one line.
    const a = (await page.getByTestId('active-keys').boundingBox())!
    const b = (await page.getByTestId('total-keys').boundingBox())!
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1)
    expect(b.x).toBeGreaterThan(a.x + a.width)
    // The period and the refresh are twins of the title card between them.
    const sides = await controls.locator('.ag-title-side').evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(); return { top: box.top, width: box.width } }))
    expect(sides).toHaveLength(2)
    expect(Math.abs(sides[0].top - sides[1].top)).toBeLessThanOrEqual(1)
    expect(Math.abs(sides[0].width - sides[1].width)).toBeLessThanOrEqual(1)
  }
  // Every figure fits its own room (owner, 6 December: "1,181,869,809 30" read as one number).
  expect(await cut(page)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} populated dashboard matrix and boundary`, async ({ page }, info) => {
    const fixture = await openDashboard(page, theme)
    await expect(page.getByTestId('account-balance')).toHaveText('¥700.00')
    await expect(page.getByTestId('primary-metrics').getByText('10.50K')).toBeVisible()
    await expect(page.getByTestId('primary-metrics')).toContainText('380ms')
    await expect(page.getByTestId('account-spending-trend').locator('canvas')).toBeVisible()
    // The two distributions are one ranked list, split by key, by model or by group.
    const split = page.getByTestId('explorer-dimension').locator('.select-trigger')
    const shares = page.getByTestId('explorer-rows')
    await expect(shares).toContainText('Example key')
    await choose(page, split, 'By model')
    await expect(shares).toContainText('fixture-model,with-comma')
    await choose(page, split, 'By group')
    await expect(shares).toContainText('Standard API group')
    await assertSharesPainted(page)
    // A quota near its limit says so on its tab before the tab is opened.
    await expect(page.locator('#account-tab-platforms')).toContainText('85%')
    await openView(page, 'platforms')
    await expect(page.getByTestId('quota-bars')).toContainText('85%')
    await openView(page, 'activity')
    await expect(page.getByTestId('account-errors')).toContainText('Rate limit example')
    if (info.project.name === 'desktop') await assertRecentErrorsLayout(page)
    await openView(page, 'keys')
    await expect(page.getByTestId('account-key-ranking')).toContainText('Example key')
    await assertPrecisionLayout(page, info.project.name === 'desktop')
    const presets = page.getByTestId('date-presets')
    const range = page.locator('#account-range-preset')
    await expect(presets).toHaveAttribute('data-value', '7d')
    const presetValues = { today: 'Today', '7d': '7 days', thisWeek: 'This week', lastWeek: 'Last week', thisMonth: 'This month', '30d': '30 days' }
    for (const [value, word] of Object.entries(presetValues)) {
      await choose(page, range, word)
      await expect(presets).toHaveAttribute('data-value', value)
      await range.click()
      await expect(page.getByRole('option', { name: word, exact: true })).toHaveAttribute('aria-selected', 'true')
      await page.keyboard.press('Escape')
    }
    await expect(presets).toHaveAttribute('data-value', '30d')
    await expect(page.locator('html')).toHaveClass(/dark/).catch(() => { if (theme === 'dark') throw new Error('dark theme was not applied') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    await assertRenderedBoundary(page)
    assertBoundary(page, fixture.requests)
    const shotName = `polish-${info.project.name}-${theme}.png`
    await captureFullPage(page, `${SHOTS}/${shotName}`)
  })
}

test('subscription allowances share header and dashboard values without adding quota counters to expenses', async ({ page }, info) => {
  const fixture = await harness(page, 'light', 'en', true)
  await gotoPortal(page, '/dashboard')
  const panel = page.getByTestId('dashboard-subscriptions')
  const mini = page.getByTestId('subscription-mini')
  await expect(panel).toBeVisible()
  await expect(mini).toBeVisible()
  // The header shows what is left; the plan's name belongs to its accessible name and to the panel behind it.
  await expect(mini.getByRole('button').first()).toHaveAccessibleName(/Studio subscription/)
  await expect(mini).toContainText('¥210.00')
  await expect(panel.locator('[data-plan-id="101"] [data-period="weekly"]')).toContainText('¥210.00')
  await expect(panel.locator('[data-period="daily"], [data-period="monthly"]')).toHaveCount(0)
  await expect(panel.locator('[data-plan-id="102"]')).toContainText('Unlimited')
  // The range's spend is said once, above the chart that draws it (owner, 6 December: said twice it was "多余").
  await expect(page.getByTestId('primary-metrics')).toContainText('¥21.00')
  for (const request of fixture.requests.filter(request => new URL(request.url()).pathname.includes('/usage'))) {
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/usage') assertWalletEvidenceQuery(request)
    else expect(url.searchParams.has('billing_type')).toBe(false)
  }
  await mini.getByRole('button').first().click()
  const details = page.locator('#header-subscription-details[role="dialog"]')
  await expect(details).toBeVisible()
  await expect(details).toContainText('Studio subscription')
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
  await expect(page.getByTestId('account-key-ranking').locator('footer')).toContainText(/2\s*活跃密钥 · 2\s*密钥总数/)
  await expect(page.getByTestId('account-usage-page')).not.toContainText('仅显示你的账户')
  await expect(page.getByTestId('account-usage-page')).not.toContainText('需要关注')
  await openView(page, 'activity')
  await expect(page.getByTestId('account-consistency')).toContainText('近 7 天调用')
  // Thirty days whatever the range above is set to, so the section says it.
  await expect(page.getByTestId('account-consistency').getByRole('heading')).toHaveText('用量稳定性 · 近 30 天')
  await page.getByTestId('account-consistency').screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-consistency.png`, scale: 'css' })
  await openView(page, 'keys')
  await expect(page.getByTestId('subscription-mini')).toContainText(/每周 剩余\s*¥210.00/)
  await expect(page.getByTestId('dashboard-subscriptions').locator('[data-period="daily"], [data-period="monthly"]')).toHaveCount(0)
  await assertPrecisionLayout(page, info.project.name === 'desktop')
  await captureFullPage(page, `${SHOTS}/polish-${info.project.name}-zh.png`)
  await page.screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-overview.png`, scale: 'css' })
  await page.getByTestId('account-spending-trend').screenshot({ path: `${SHOTS}/polish-${info.project.name}-zh-charts.png`, scale: 'css' })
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
  // The rolling thirty days are part of the section on consistency now.
  await openView(page, 'activity')
  const rolling = page.getByTestId('account-consistency')
  await expect(rolling).toContainText('19.03K')
  await expect(rolling).toContainText('1.18B')
  await expect(rolling).not.toContainText('1,181,869,809')
  await expect(rolling.locator('dd', { hasText: '1.18B' })).toHaveAttribute('title', /1,181,869,809/)
  const boxes = await rolling.locator('.account-consistency-metrics dd').evaluateAll(values => values.map(value => {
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
  // The countdown is the hint of the choice it belongs to.
  const refresh = page.getByTestId('refresh-control').locator('.ag-select')
  const trigger = page.locator('#account-refresh-interval')
  for (const [value, word] of [['0', 'Off'], ['30', '30s'], ['60', '1m'], ['300', '5m'], ['900', '15m']]) {
    await choose(page, trigger, word)
    await expect(refresh).toHaveAttribute('data-value', value)
  }
  await choose(page, trigger, '5m')
  await expect(refresh).toHaveAttribute('title', /Next refresh in \d+s/)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(refresh).toHaveAttribute('title', 'Paused while hidden')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(refresh).toHaveAttribute('title', /Next refresh in \d+s/)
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
  if (info.project.name !== 'phone') await ranking.getByRole('button', { name: 'Range spend' }).click()
  await ranking.getByRole('button', { name: 'Open details' }).first().click()
  await expect(page.getByTestId('account-key-drilldown')).toBeInViewport()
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
  await openView(page, 'activity')
  const active = page.getByTestId('account-active-now')
  const span = active.getByTestId('account-active-window').locator('.select-trigger')
  for (const label of ['12 hours', '24 hours', '60 minutes']) {
    await choose(page, span, label)
    await span.click()
    await expect(page.getByRole('option', { name: label, exact: true })).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
  }
  await expect(page.getByTestId('account-consistency')).toContainText('Active days')
  await expect(page.getByTestId('account-consistency')).not.toContainText('No data')
  const complete = keyActivityFixture()
  complete.keys[0].requests = 6001
  complete.active_windows.forEach(window => { window.requests = 6001; window.rpm = 6001 / (window.id === '60m' ? 60 : window.id === '12h' ? 720 : 1440) })
  await page.route('**/api/v1/usage/dashboard/snapshot-v2**', route => route.fulfill({ json: { code: 0, data: { trend: [], models: [], groups: [], key_activity_status: 'available', key_activity: complete } } }))
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(active).toContainText('6,001')
  await expect(page.getByTestId('account-usage-page')).not.toContainText('5,000')
  // The same count in the ranking of the keys, its digits grouped alike.
  await openView(page, 'keys')
  await expect(page.getByTestId('account-key-ranking')).toContainText('6,001')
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
  await openView(page, 'activity')
  await expect(page.getByTestId('account-errors')).toContainText('Rate limit example')
  const errorRow = page.getByTestId('account-errors').locator('.data-card:visible, tbody tr:visible').first()
  await expect(errorRow).toBeVisible()
  await errorRow.click()
  await expect.poll(() => fixture.requests.some(request => new URL(request.url()).pathname.endsWith('/usage/errors/10'))).toBe(true)
  // It opens under the list and comes into view: under ten cards on a phone the press would seem to do nothing.
  await expect(page.getByTestId('account-error-detail')).toBeInViewport()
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
  // One 充值 on the page (owner, 6 December): the star's. The notice offers it only where the console has no purchase page.
  await expect(page.getByTestId('service-top-up')).toHaveCount(0)
  await page.getByTestId('account-top-up').click()
  await expect(page).toHaveURL(/\/purchase$/)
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
