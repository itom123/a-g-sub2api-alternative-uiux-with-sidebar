import { test, expect, type Page } from '@playwright/test'
import { prepare, settings } from './fixtures'

const instance = { id: 7, tenant_slug: 'fixture-workspace', name: 'Example workspace', status: 'running', created_at: '2026-10-01T09:00:00Z', updated_at: '2026-10-01T09:00:00Z' }
const models = ['example-model-with-a-very-long-identifier-'.repeat(3), 'reasoning-model', 'coding-model', 'general-model']
const fleet = { ...instance, user_id: 1, user_email: 'long-workspace-owner@example.test', billing_group: 'OpenClaw', billing_rate: .3, api_key_status: 'active', connection_count: 2, connected_count: 1, request_count: 999_999, usage_cost: 1234.5, token_count: 987_654_321, requests_7d: 12_345, usage_cost_7d: 99.5, last_request_at: '2026-10-19T09:00:00Z', allowed_models: models, default_model: models[0], models_source: 'group', mapping_enabled: true, model_sync: 'synced', connections: [{ kind: 'wechat', title: 'WeChat', status: 'pending', label: '', updated_at: '2026-10-19T09:00:00Z' }, { kind: 'telegram', title: 'Telegram', status: 'connected', label: 'customer-support-bot-with-a-long-name', updated_at: '2026-10-19T09:00:00Z' }] }
const fulfill = (data: unknown) => ({ json: { code: 0, data } })
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}
for (const theme of ['light', 'dark'] as const) {
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    test(`${theme} responsive Glaud and fleet ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name === 'phone' && width !== 390, 'Desktop project covers the full viewport matrix.')
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.setViewportSize({ width, height: 1000 })
      await prepare(page, theme, true, 'admin')
      await page.route('**/api/v1/admin/openclaw/instances*', route => route.fulfill(fulfill({ items: [fleet, { ...fleet, id: 8, name: 'Second workspace' }] })))
      await page.goto('/glaud', { waitUntil: 'networkidle' })
      await expect(page.getByRole('heading', { name: 'Glaud', exact: true })).toBeVisible()
      await noOverflow(page)
      expect((await page.locator('.glaud-page').boundingBox())!.width).toBeGreaterThan((await page.locator('.ag-workspace').boundingBox())!.width - 70)
      await page.screenshot({ path: info.outputPath(`glaud-${width}.png`), fullPage: true })
      await page.goto('/admin/openclaw', { waitUntil: 'networkidle' })
      await expect(page.getByText('Example workspace', { exact: true })).toBeVisible()
      await expect(page.locator('.fleet-model-list .ag-switch-label').first()).toHaveText(models[0])
      await expect(page.locator('.fleet-services li').first()).toContainText('Set-up not finished')
      await noOverflow(page)
      const rootWidth = (await page.locator('.fleet-page').boundingBox())!.width
      // One card per workspace, each within the page however long its model names are.
      await expect(page.getByTestId('fleet-workspace')).toHaveCount(2)
      for (const card of await page.getByTestId('fleet-workspace').all()) expect((await card.boundingBox())!.width).toBeLessThanOrEqual(rootWidth + 1)
      await page.screenshot({ path: info.outputPath(`fleet-${width}.png`), fullPage: true })
      if (width >= 1024) {
        await page.locator('.sidebar-logo').click()
        await expect.poll(async () => (await page.locator('.fleet-page').boundingBox())!.width).toBeGreaterThan(rootWidth + 200)
        await noOverflow(page)
      }
      expect(errors).toEqual([])
    })
  }
}
const coverage = { requested_start: '2026-10-18T12:00:00Z', requested_end: '2026-10-19T12:00:00Z', coverage_start: '2026-10-18T12:00:00Z', data_through: '2026-10-19T12:00:00Z', computed_at: '2026-10-19T12:00:00Z', aggregation_lag_seconds: 0, coverage_complete: true, bucket_seconds: 3600 }
const baseMetric = { has_observation: false, request_count: 0, success_requests: 0, error_requests: 0, token_count: 0, rpm: 0, tpm: 0, error_rate: 0, cache_rate: 0, cache_rate_numerator: 0, cache_rate_denominator: 0, ttft: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null }, duration: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null } }
const health = { overall: 'unknown', error_rate: 'unknown', ttft: 'unknown', minimum_sample: 50 }
const rows = [
  { platform: 'openai', model: 'observed-low-sample', metrics: { ...baseMetric, has_observation: true }, health },
  { platform: 'openai', model: 'observed-errors-only', metrics: { ...baseMetric, has_observation: true, error_rate: 1 }, health },
  { platform: 'openai', model: 'unobserved-model', metrics: baseMetric, health },
]
async function monitorFixtures(page: Page) {
  await prepare(page, 'light')
  await page.addInitScript(() => { if (window.__APP_CONFIG__) window.__APP_CONFIG__.compact_home_enabled = false })
  await page.route('**/api/v1/settings/public*', route => route.fulfill(fulfill({ ...settings, compact_home_enabled: false })))
  await page.route('**/api/v1/channel-monitor-v2/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/models')) return route.fulfill(fulfill({ items: rows, coverage }))
    if (path.endsWith('/matrix')) return route.fulfill(fulfill({ items: rows.map(row => ({ ...row, group_id: 1, group_name: 'Standard', buckets: [{ bucket_start: '2026-10-19T11:00:00Z', metrics: row.metrics, health }] })), coverage, group_by: 'platform_group' }))
    if (path.endsWith('/dimensions')) return route.fulfill(fulfill({ platforms: [], groups: [], models: [] }))
    return route.fulfill(fulfill({ config: { refresh_interval_seconds: 60 }, coverage, metrics: rows[0].metrics, health, trend: [] }))
  })
  await page.route('**/api/v1/model-plaza*', route => route.fulfill(fulfill({ groups: [{ id: 1, name: 'Standard', platform: 'openai', models: rows.map(row => ({ name: row.model, platform: row.platform })) }] })))
  await page.route('**/api/v1/channels/available*', route => route.fulfill(fulfill([{ name: 'Standard', platforms: [{ platform: 'openai', groups: [{ id: 1 }] }] }])))
}
test('home and monitor preserve redacted and error-only traffic', async ({ page }) => {
  await monitorFixtures(page)
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.locator('.ag-live-groups')).toContainText('observed-low-sample')
  await expect(page.locator('.ag-live-groups')).toContainText('observed-errors-only')
  await expect(page.locator('.ag-live-groups')).not.toContainText('unobserved-model')
  await page.getByRole('checkbox', { name: /显示待观测模型/ }).check()
  await expect(page.locator('.ag-live-groups')).toContainText('unobserved-model')
  await page.goto('/monitor', { waitUntil: 'networkidle' })
  await expect(page.locator('.ag-monitor-models tbody tr')).toHaveCount(2)
  await page.getByRole('checkbox', { name: /Show models awaiting observation/ }).check()
  await expect(page.locator('.ag-monitor-models tbody tr')).toHaveCount(3)
  const emptyRow = page.locator('.ag-monitor-models tbody tr').filter({ hasText: 'unobserved-model' })
  await expect(emptyRow.locator('td').nth(1)).toContainText('—')
  await expect(emptyRow).not.toContainText('100.0%')
  await noOverflow(page)
})
test('home distinguishes channel errors from empty permissions', async ({ page }) => {
  await monitorFixtures(page)
  await page.route('**/api/v1/channels/available*', route => route.fulfill({ status: 503, json: { message: 'Fixture unavailable' } }))
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.getByRole('alert')).toContainText('可用分组刷新失败')
  await expect(page.getByText('暂无可用模型，请联系管理员确认分组权限。')).toHaveCount(0)
})
for (const lastUsed of [undefined, '2026-10-18T15:42:00Z']) {
  test(`workspace activity timestamp ${lastUsed || 'absent'}`, async ({ page }) => {
    await prepare(page, 'light')
    await page.route('**/api/v1/openclaw/lifecycle*', route => route.fulfill(fulfill({ instance, can_create: false, self_service_enabled: true })))
    await page.route('**/api/v1/openclaw/instances/7/connections*', route => route.fulfill(fulfill({ items: [] })))
    await page.route('**/api/v1/openclaw/dashboard*', route => route.fulfill(fulfill({ instance, fleet_state: 'running', checked_at: '2026-10-19T12:00:00Z', connection_count: 0, connected_count: 0, api_key: { name: 'Billing key', status: 'active', usage_count: 999, usage_cost: 1, last_used_at: '2026-10-19T12:00:00Z', last_request_at: lastUsed } })))
    await page.goto('/connections', { waitUntil: 'networkidle' })
    const activity = page.locator('.metric-card').filter({ hasText: 'Latest activity' })
    if (lastUsed) await expect(activity.locator('time')).toHaveAttribute('datetime', lastUsed)
    else await expect(activity).toContainText('No requests yet')
    await expect(activity).not.toContainText('999')
    await expect(page.locator('.billing-api-stats')).toContainText('999')
    await expect(page.locator('.billing-api-stats')).toContainText('¥7.00')
    await expect(page.locator('.billing-api-stats')).not.toContainText('$')
    await noOverflow(page)
  })
}

test('empty observation windows stay compact and can reveal the catalog', async ({ page }) => {
  await monitorFixtures(page)
  await page.route('**/api/v1/channel-monitor-v2/models*', route => route.fulfill(fulfill({ items: rows.map(row => ({ ...row, metrics: baseMetric })), coverage })))
  await page.route('**/api/v1/channel-monitor-v2/snapshot*', route => route.fulfill(fulfill({ config: { refresh_interval_seconds: 60 }, coverage, metrics: baseMetric, health, trend: [] })))
  await page.route('**/api/v1/channel-monitor-v2/matrix*', route => route.fulfill(fulfill({ items: [], coverage, group_by: 'platform_group' })))
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.locator('.ag-home-live')).toContainText('当前暂无近期观测')
  await expect(page.locator('.ag-live-groups article')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /显示待观测模型/ }).check()
  await expect(page.locator('.ag-live-groups')).toContainText('unobserved-model')
  await page.goto('/monitor', { waitUntil: 'networkidle' })
  await expect(page.getByText('No recent observations. Include models awaiting observation to see all rows.')).toBeVisible()
  await expect(page.locator('.ag-monitor-models tbody tr')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /Show models awaiting observation/ }).check()
  await expect(page.locator('.ag-monitor-models tbody tr')).toHaveCount(3)
  await expect(page.locator('.ag-monitor-models')).not.toContainText('100.0%')
})

test('home retains the permitted catalog during a failed refresh', async ({ page }) => {
  await monitorFixtures(page)
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.locator('.ag-live-groups')).toContainText('observed-low-sample')
  await page.route('**/api/v1/channels/available*', route => route.fulfill({ status: 503, json: { message: 'Fixture unavailable' } }))
  await page.locator('.ag-home-live button').click()
  await expect(page.getByRole('alert')).toContainText('可用分组刷新失败')
  await expect(page.locator('.ag-live-groups')).toContainText('observed-low-sample')
})

test('home distinguishes empty permissions from unobserved models', async ({ page }) => {
  await monitorFixtures(page)
  await page.route('**/api/v1/channels/available*', route => route.fulfill(fulfill([])))
  await page.goto('/home', { waitUntil: 'networkidle' })
  await expect(page.getByText('暂无可用模型，请联系管理员确认分组权限。')).toBeVisible()
  await page.getByRole('checkbox', { name: /显示待观测模型/ }).check()
  await expect(page.locator('.ag-live-groups article')).toHaveCount(0)
})

test('token trend renders within the viewport with a single scale', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin')
  const stats = Object.fromEntries('total_users today_new_users active_users hourly_active_users total_api_keys active_api_keys total_accounts normal_accounts error_accounts ratelimit_accounts overload_accounts total_requests total_input_tokens total_output_tokens total_cache_creation_tokens total_cache_read_tokens total_tokens total_cost total_actual_cost today_requests today_input_tokens today_output_tokens today_cache_creation_tokens today_cache_read_tokens today_tokens today_cost today_actual_cost average_duration_ms uptime rpm tpm'.split(' ').map(key => [key, 0]))
  await page.route('**/api/v1/admin/dashboard/snapshot-v2*', route => route.fulfill(fulfill({ stats, trend: [
    { date: '2026-10-18', requests: 2, input_tokens: 200, output_tokens: 50, cache_creation_tokens: 300, cache_read_tokens: 500000, cost: .1, actual_cost: .05 },
    { date: '2026-10-19', requests: 3, input_tokens: 500, output_tokens: 80, cache_creation_tokens: 100, cache_read_tokens: 900000, cost: .2, actual_cost: .1 },
  ], models: [] })))
  await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })
  const chart = page.getByTestId('dashboard-token-trend')
  await expect(chart.locator('canvas')).toBeVisible()
  await expect(chart).toContainText('The four token types share one scale')
  await chart.scrollIntoViewIfNeeded()
  const bounds = (await chart.locator('canvas').boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await chart.screenshot({ path: info.outputPath('token-single-axis.png') })
  await noOverflow(page)
})

test('admin dashboard refreshes in place: figures glitch, charts stay, and who is using AG_> now breathes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await prepare(page, 'light', true, 'admin')
  // Each snapshot moves today's requests on, so a refresh changes a figure.
  let tick = 0
  const stats = Object.fromEntries('total_users today_new_users active_users hourly_active_users total_api_keys active_api_keys total_accounts normal_accounts error_accounts ratelimit_accounts overload_accounts total_requests total_input_tokens total_output_tokens total_cache_creation_tokens total_cache_read_tokens total_tokens total_cost total_actual_cost today_requests today_input_tokens today_output_tokens today_cache_creation_tokens today_cache_read_tokens today_tokens today_cost today_actual_cost average_duration_ms uptime rpm tpm'.split(' ').map(key => [key, 10]))
  await page.route('**/api/v1/admin/dashboard/snapshot-v2*', route => route.fulfill(fulfill({ stats: { ...stats, today_requests: 2676 + 7 * tick++ }, trend: [
    { date: '2026-10-18', requests: 2, input_tokens: 200, output_tokens: 50, cache_creation_tokens: 300, cache_read_tokens: 500000, cost: .1, actual_cost: .05 },
    { date: '2026-10-19', requests: 3 + tick, input_tokens: 500, output_tokens: 80, cache_creation_tokens: 100, cache_read_tokens: 900000 + tick * 1000, cost: .2, actual_cost: .1 },
  ], models: [{ model: 'gpt-6.2-sol', requests: 5, input_tokens: 700, output_tokens: 130, cache_creation_tokens: 400, cache_read_tokens: 1400000, total_tokens: 1401230, cost: .3, actual_cost: .15, account_cost: .3 }] })))
  await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })

  // The trends come first and the model table closes the page (owner, 6 December).
  const order = await page.evaluate(() => ['dashboard-token-trend', 'dashboard-user-trend', 'dashboard-model-distribution'].map(id => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top))
  expect(order[0]).toBeLessThan(order[1]!)
  expect(order[1]).toBeLessThan(order[2]!)

  // The quiet clock: on by default, remembered when turned off.
  const clock = page.getByTestId('dashboard-auto-refresh')
  await expect(clock).toHaveAttribute('aria-pressed', 'true')
  await clock.click()
  await expect(clock).toHaveAttribute('aria-pressed', 'false')
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByTestId('dashboard-auto-refresh')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('dashboard-auto-refresh').click()

  // A refresh changes the figure in place with the AG glitch (owner, 6 December: glitch and ASCII instead of the
  // split-flap, which nudged text up and down), never moves it vertically, and never blanks a chart.
  const figure = page.locator('.card').filter({ hasText: 'Today Requests' }).locator('.ag-gv').first()
  const before = await figure.textContent()
  const top = (await figure.boundingBox())!.y
  await page.locator('.ag-dashboard-refresh button').last().click()
  await expect(page.locator('.ag-gv[data-frame]').first()).toBeAttached()
  expect((await figure.boundingBox())!.y).toBe(top)
  await expect(page.getByTestId('dashboard-token-trend').locator('canvas')).toBeVisible()
  await expect(page.locator('.ag-gv[data-frame]')).toHaveCount(0)
  expect(await figure.textContent()).not.toBe(before)
  expect((await figure.boundingBox())!.y).toBe(top)

  // Users calling in the last five minutes (fixture 101 and 103) breathe at the end of their lines and in the list.
  const users = page.getByTestId('dashboard-user-trend')
  await users.scrollIntoViewIfNeeded()
  await expect(users.getByTestId('dashboard-user-live')).toHaveCount(2)
  await expect(users.getByTestId('dashboard-user-live-marker')).toHaveCount(2)
  // Squares, like every mark in the system, and each marker centred on its line's last point (owner, 6 December).
  expect(await users.getByTestId('dashboard-user-live').first().evaluate(el => getComputedStyle(el).borderRadius)).toBe('0px')
  const marker = await users.getByTestId('dashboard-user-live-marker').first().evaluate(el => ({ radius: getComputedStyle(el).borderRadius, transform: getComputedStyle(el).transform, width: el.getBoundingClientRect().width }))
  expect(marker.radius).toBe('0px')
  expect(marker.transform).toBe('matrix(1, 0, 0, 1, -5, -5)')

  // The users list marks the same people.
  await page.goto('/admin/users', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('user-live')).toHaveCount(1)
  // A square flush on the avatar's outer lower right corner, whatever the frame's rendered width.
  const corner = await page.getByTestId('user-live').evaluate((dot) => {
    const avatar = dot.parentElement!.querySelector('div')!.getBoundingClientRect()
    const mark = dot.getBoundingClientRect()
    return { right: avatar.right - mark.right, bottom: avatar.bottom - mark.bottom, radius: getComputedStyle(dot).borderRadius }
  })
  expect(Math.abs(corner.right)).toBeLessThanOrEqual(0.01)
  expect(Math.abs(corner.bottom)).toBeLessThanOrEqual(0.01)
  expect(corner.radius).toBe('0px')
})

test('admin time charts line up vertically and mark the same time together', async ({ page }) => {
  await prepare(page, 'light', true, 'admin')
  await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })
  const token = page.getByTestId('dashboard-token-trend')
  const users = page.getByTestId('dashboard-user-trend')
  await users.scrollIntoViewIfNeeded()
  await expect(token.locator('canvas')).toBeVisible()
  await expect(users.locator('canvas')).toBeVisible()
  // One plot width for both, so a time sits at the same x in each (owner, 5 December).
  const a = (await token.locator('canvas').boundingBox())!
  const b = (await users.locator('canvas').boundingBox())!
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1)
  await expect(token.getByTestId('token-trend-focus')).toHaveText('Range total')
  await users.locator('canvas').evaluate(element => element.scrollIntoView({ block: 'center' }))
  const box = (await users.locator('canvas').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 3 })
  // Hovering the users' chart switches the token list to that time.
  await expect(token.getByTestId('token-trend-focus')).not.toHaveText('Range total')
  await page.mouse.move(2, 2)
  await expect(token.getByTestId('token-trend-focus')).toHaveText('Range total')
})

test('admin dashboard fills quick actions in whole rows and lists many users beside their chart', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin')
  await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('dashboard-quick-actions').locator('.ag-quick-tile')).toHaveCount(8)

  const panel = page.getByTestId('dashboard-user-trend')
  await panel.scrollIntoViewIfNeeded()
  await expect(panel.locator('canvas')).toBeVisible()
  const rows = panel.locator('.ag-user-trend-rows > li')
  await expect(rows).toHaveCount(14)
  await expect(rows.first()).toContainText('studio-alpha')
  if (info.project.name === 'desktop') {
    // Golden section: the plot is a golden rectangle and the list never makes the row taller than the plot.
    const plot = (await panel.locator('.ag-user-trend-plot').boundingBox())!
    const list = (await panel.getByTestId('dashboard-user-trend-list').boundingBox())!
    expect(Math.abs(list.height - plot.height)).toBeLessThanOrEqual(1)
    expect(plot.width / plot.height).toBeCloseTo(1.618, 1)
    expect(plot.width / (plot.width + list.width)).toBeGreaterThan(0.6)
  }

  // Hiding a user keeps everyone else and offers the way back.
  const first = rows.first().getByRole('button')
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'false')
  await panel.getByRole('button', { name: /Show all/ }).click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await panel.screenshot({ path: info.outputPath('multi-user-panel.png') })
  await noOverflow(page)
})
