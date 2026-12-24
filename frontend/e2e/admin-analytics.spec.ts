import { expect, test, type Locator } from '@playwright/test'
import { withChartLibrary } from './chart-library'
import { prepare } from './fixtures'

const thresholds = { minimum_sample: 50, warning_error_rate: .05, critical_error_rate: .2, target_ttft_ms: 1000, warning_ttft_ms: 3000, critical_ttft_ms: 10000, warning_cache_rate: .8, critical_cache_rate: .5, error_weight: .6, ttft_weight: .2, cache_weight: .2 }
const config = { version: 1, enabled: true, refresh_interval_seconds: 60, platforms: [{ platform: 'openai', enabled: true, models: [] }], group_ids: [], ignored_error_categories: ['authentication'], health_thresholds: thresholds }
const latency = { sample_count: 90, p50_ms: 1250, p95_ms: 2500, avg_ms: 1350 }
const metrics = { request_count: 100, success_requests: 90, error_requests: 10, token_count: 10000, rpm: 1.5, tpm: 160, error_rate: .1, cache_rate: .85, cache_rate_numerator: 8500, cache_rate_denominator: 10000, ttft: latency, duration: latency }
const health = { overall: 'warning', score: 65, error_rate: 'warning', ttft: 'healthy', minimum_sample: 50, thresholds }
const coverage = { requested_start: '2026-12-09T00:00:00Z', requested_end: '2026-12-10T00:00:00Z', coverage_start: '2026-12-09T00:00:00Z', data_through: '2026-12-10T00:00:00Z', computed_at: '2026-12-10T00:01:00Z', aggregation_lag_seconds: 60, coverage_complete: true, bucket_seconds: 3600 }
const snapshot = { config, coverage, metrics, health, trend: Array.from({ length: 24 }, (_, index) => ({ bucket_start: `2026-12-09T${String(index).padStart(2, '0')}:00:00Z`, metrics: { ...metrics, error_rate: .01 + index / 300, cache_rate: .8 + index / 200 }, health })) }

async function settlePlots(page: import('@playwright/test').Page) {
  const settled = await page.evaluate(async () => {
    await document.fonts.ready
    return new Promise<boolean>(resolve => {
      let previous = ''
      let stable = 0
      let frames = 0
      const frame = () => {
        const current = Array.from(document.querySelectorAll('canvas')).map(canvas => canvas.toDataURL()).join('|')
        stable = current === previous ? stable + 1 : 0
        previous = current
        if (stable >= 6 || ++frames >= 180) resolve(stable >= 6)
        else requestAnimationFrame(frame)
      }
      frame()
    })
  })
  expect(settled).toBe(true)
}

function dashboard(days: number) {
  const daily = Array.from({ length: days }, (_, index) => ({ date: new Date(Date.UTC(2026, 11, 11 - days + index)).toISOString().slice(0, 10), amount: { CNY: 100 + index % 7 * 40, USD: index % 2 ? 20 : 0 }, count: index % 2 ? 3 : 2 }))
  const total = daily.reduce((sum, day) => sum + day.amount.CNY, 0)
  const usd = daily.reduce((sum, day) => sum + day.amount.USD, 0)
  return { today_amount: daily.at(-1)!.amount, total_amount: { CNY: total, USD: usd }, avg_amount: { CNY: total / (days * 2), USD: 20 }, total_count: days * 2 + Math.floor(days / 2), today_count: daily.at(-1)!.count, daily_series: daily, payment_methods: [{ type: 'alipay', amount: { CNY: total }, count: days * 2 }], top_users: { CNY: [{ user_id: 1, email: 'customer-with-long-address@example.invalid', amount: total * .4 }, { user_id: 2, email: 'second@example.invalid', amount: total * .2 }], USD: [{ user_id: 3, email: 'usd@example.invalid', amount: usd }] }, analytics: {
    period_start: '2026-11-11T00:00:00Z', period_end: '2026-12-10T16:00:00Z', timezone: 'UTC', previous_amount: { CNY: total / 1.2, USD: usd / 2 }, previous_count: days, created_orders: 90, converted_orders: 70, paying_users: 32, repeat_paying_users: 9,
    currency_order_counts: { CNY: days * 2, USD: Math.floor(days / 2) }, daily_currency_counts: Object.fromEntries(daily.map(day => [day.date, { CNY: 2, USD: day.count - 2 }])), cohort_refund_amount: { CNY: 35 }, cohort_net_amount: { CNY: total - 35, USD: usd },
    status_counts: [{ status: 'COMPLETED', count: 65 }, { status: 'EXPIRED', count: 15 }, { status: 'PENDING', count: 5 }, { status: 'REFUNDED', count: 5 }], products: [{ order_type: 'balance', count: days, amount: { CNY: total * .6, USD: usd } }, { order_type: 'subscription', count: days, amount: { CNY: total * .4 } }],
  } }
}

async function assertMonitorControlGeometry(monitor: Locator) {
  const geometry = await monitor.evaluate(root => {
    const rect = (element: Element) => {
      const box = element.getBoundingClientRect()
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right }
    }
    return {
      iconSize: Number.parseFloat(getComputedStyle(root).getPropertyValue('--ag-icon-control')),
      viewport: innerWidth,
      head: Array.from(root.querySelector('header')!.querySelectorAll('.ag-title-side'), rect),
      band: rect(root.querySelector('.channel-overview-controls')!),
      rooms: Array.from(root.querySelectorAll('.channel-overview-controls > *'), rect),
      icons: Array.from(root.querySelectorAll('header svg'), rect),
    }
  })
  expect(geometry.rooms.length).toBeGreaterThanOrEqual(3)
  expect(geometry.icons.length).toBeGreaterThanOrEqual(4)
  for (const icon of geometry.icons) {
    expect(icon.width).toBeGreaterThanOrEqual(geometry.iconSize - .5)
    expect(icon.height).toBeGreaterThanOrEqual(geometry.iconSize - .5)
  }
  // The two controls of the head are twins, as high as the controls under it (40px, contract: controls).
  expect(geometry.head).toHaveLength(2)
  for (const side of geometry.head) {
    expect(Math.abs(side.height - 40)).toBeLessThanOrEqual(1)
    expect(Math.abs(side.width - geometry.head[0]!.width)).toBeLessThanOrEqual(1)
  }
  // The controls are free fields of one set: 40px high, one width, from edge to edge, none over another. On a phone they stand in pairs and a last odd one takes its row.
  const rows = new Map<number, typeof geometry.rooms>()
  for (const room of geometry.rooms) {
    expect(Math.abs(room.height - 40)).toBeLessThanOrEqual(1)
    rows.set(Math.round(room.y), [...(rows.get(Math.round(room.y)) ?? []), room])
  }
  if (geometry.viewport >= 768) expect(rows.size).toBe(1)
  for (const row of rows.values()) {
    expect(Math.abs(row[0]!.x - geometry.band.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(row.at(-1)!.right - geometry.band.right)).toBeLessThanOrEqual(1)
    for (const [index, room] of row.entries()) {
      expect(Math.abs(room.width - row[0]!.width)).toBeLessThanOrEqual(1)
      if (index) expect(room.x).toBeGreaterThanOrEqual(row[index - 1]!.right - .5)
    }
  }
}

for (const theme of ['light', 'dark'] as const) {
  for (const locale of ['zh', 'en'] as const) {
    for (const width of [320, 390, 768, 1440, 2000]) {
      test(`${theme} ${locale} admin analytics at ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 1000 })
        await prepare(page, theme, true, 'admin', locale)
        const failures: string[] = []
        page.on('pageerror', error => failures.push(error.message))
        const queries: URL[] = []
        const legacyRequests: string[] = []
        page.on('request', request => { if (/\/api\/v1\/admin\/channel-monitors(?:[/?]|$)/.test(request.url())) legacyRequests.push(request.url()) })
        let empty = false
        let offline = false
        await page.route('**/api/v1/admin/channel-monitor-v2/**', async route => {
          const url = new URL(route.request().url())
          queries.push(url)
          const endpoint = url.pathname.split('/').at(-1)
          const data = endpoint === 'config' ? config : endpoint === 'dimensions' ? { platforms: [{ value: 'openai', label: 'OpenAI', request_count: 100 }, { value: 'anthropic', label: 'Anthropic', request_count: 0 }], groups: [{ id: 1, name: 'Production group', platform: 'openai', request_count: 100 }, { id: 2, name: 'Research group', platform: 'openai', request_count: 0 }], models: [] }
            : endpoint === 'matrix' ? { coverage, group_by: 'platform_group', items: empty ? [] : [{ platform: 'openai', group_id: 1, group_name: 'Production group', metrics, health, buckets: [] }] }
              : endpoint === 'errors' ? { coverage, items: empty ? [] : [{ category: 'authentication', count: 4, rate: .04, ignored: true }, { category: 'upstream_5xx', count: 10, rate: .1 }] }
                : empty ? { ...snapshot, trend: [], metrics: { ...metrics, request_count: 0, success_requests: 0, error_requests: 0, cache_rate_denominator: 0, ttft: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null } }, health: { ...health, overall: 'unknown', score: null } } : snapshot
          await route.fulfill({ json: { code: 0, data } })
        })
        await page.goto('/admin/channels/monitor', { waitUntil: 'networkidle' })
        const monitor = page.getByTestId('channel-overview')
        await expect(page.locator('main h1')).toHaveCount(0)
        await expect(page.locator('main [role="tablist"]')).toHaveCount(0)
        await expect(monitor.getByTestId('monitor-health')).toContainText('65')
        await expect(monitor.getByTestId('monitor-success')).toContainText('90.0%')
        await expect(monitor.locator('table').first()).toContainText('Production group')
        // The fixture ends weeks ago: old figures are called old, over them and in every row, never healthy.
        await expect(monitor.getByTestId('monitor-limits')).toBeVisible()
        await expect(monitor.locator('table').first().locator('tbody tr')).toContainText(locale === 'zh' ? '已过期' : 'Out of date')
        await assertMonitorControlGeometry(monitor)
        const choose = async (filter: string, option: string) => {
          await monitor.getByTestId(filter).locator('.select-trigger').click()
          await page.getByRole('option', { name: option, exact: true }).click()
        }
        await choose('monitor-platform', 'OpenAI')
        await expect.poll(() => queries.some(url => url.pathname.endsWith('/snapshot') && url.searchParams.get('platform') === 'openai')).toBe(true)
        await choose('monitor-group', 'Production group')
        await expect.poll(() => queries.some(url => url.pathname.endsWith('/snapshot') && url.searchParams.get('group_id') === '1')).toBe(true)
        await expect(monitor.getByTestId('monitor-health')).toContainText('65')
        await assertMonitorControlGeometry(monitor)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
        await settlePlots(page)
        const legend = await monitor.locator('.ag-monitor-key .ag-chart-key-cell-name > span').evaluateAll(nodes => nodes.map(el => ({
          height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight), overflow: el.scrollWidth - el.clientWidth,
        })))
        for (const label of legend) {
          expect(label.height, 'Measured legend columns keep names to at most two lines').toBeLessThanOrEqual(label.line * 2 + 1)
          expect(label.overflow).toBeLessThanOrEqual(1)
        }
        const ticks = await withChartLibrary(page, Chart => {
          const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="channel-overview"] canvas')
          const chart = canvas && Chart.getChart(canvas)
          if (!chart) throw new Error('Native monitor chart is not ready')
          return chart.scales.x.getLabelItems().map((item: any) => {
            chart.ctx.font = item.font.string
            const lines = Array.isArray(item.label) ? item.label : [String(item.label)]
            const size = Math.max(...lines.map((line: string) => chart.ctx.measureText(line).width))
            const x = item.options.translation[0]
            const align = item.options.textAlign
            const left = x - (align === 'right' ? size : align === 'center' ? size / 2 : 0)
            return { lines, left, right: left + size }
          }) as Array<{ lines: string[]; left: number; right: number }>
        })
        expect(ticks.length).toBeGreaterThan(0)
        for (let i = 0; i < ticks.length; i++) {
          expect(ticks[i]!.lines.join(' ')).not.toContain('…')
          if (i) expect(ticks[i]!.left - ticks[i - 1]!.right, 'Native time labels retain a readable gap').toBeGreaterThanOrEqual(7)
        }
        await info.attach('monitor-time-labels', { body: JSON.stringify(ticks, null, 2), contentType: 'application/json' })
        await page.screenshot({ path: info.outputPath('channel-monitor.png'), fullPage: true })
        // Settings remain reachable without replacing the overview, and closing reloads config/data.
        await monitor.getByRole('button', { name: locale === 'zh' ? '监控设置' : 'Monitor settings' }).click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await page.getByRole('button', { name: locale === 'zh' ? '关闭对话框' : 'Close modal' }).click()
        empty = true
        await monitor.getByTestId('refresh-button').click()
        await expect(monitor.getByTestId('monitor-success')).toHaveText('—')
        await expect(monitor.getByTestId('monitor-health')).toContainText('—')
        expect(legacyRequests).toEqual([])

        await page.route('**/api/v1/admin/payment/dashboard**', route => offline ? route.fulfill({ status: 503, json: { message: 'fixture unavailable' } }) : route.fulfill({ json: { code: 0, data: dashboard(Number(new URL(route.request().url()).searchParams.get('days') || 30)) } }))
        await page.goto('/admin/orders/dashboard', { waitUntil: 'networkidle' })
        const payment = page.getByTestId('payment-analytics')
        await expect(payment.getByTestId('payment-gross')).toContainText('CNY')
        await expect(payment.getByTestId('payment-conversion')).toContainText('77.8%')
        await expect(payment.getByTestId('payment-change')).toContainText('+20%')
        const series = payment.getByTestId('chart-key').getByRole('checkbox')
        await expect(series).toHaveCount(2)
        await series.first().click()
        await expect(series.first()).toHaveAttribute('aria-checked', 'false')
        await series.first().click()
        await expect(payment).not.toContainText(locale === 'zh' ? '支付方式分布' : 'Payment distribution')
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
        await settlePlots(page)
        await page.screenshot({ path: info.outputPath('payment-overview.png'), fullPage: true })
        await payment.getByTestId('payment-currency').selectOption('USD')
        await expect(payment.getByTestId('payment-gross')).toContainText('USD')
        await expect(payment.getByTestId('payment-net')).toContainText('USD')
        await payment.getByRole('button', { name: locale === 'zh' ? '7 天' : '7 days', exact: true }).click()
        await expect(payment.getByTestId('payment-gross')).toContainText('60')
        offline = true
        await payment.getByTestId('refresh-button').click()
        await expect(payment.getByRole('alert')).toBeVisible()
        await expect(payment.getByTestId('payment-gross')).toContainText('60')
        expect(failures).toEqual([])
      })
    }
  }
}

// One frame holds the score and its four readings, and the page waits in its own shape: nothing moves when the figures arrive.
for (const width of [390, 768, 1440]) {
  test(`the channel overview waits in the shape it will have at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await prepare(page, 'light', true, 'admin', 'zh')
    let answer = () => {}
    const held = new Promise<void>(resolve => { answer = resolve })
    const fresh = { ...coverage, data_through: new Date().toISOString(), computed_at: new Date().toISOString() }
    await page.route('**/api/v1/admin/channel-monitor-v2/**', async route => {
      const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)
      await held
      await route.fulfill({ json: { code: 0, data: endpoint === 'dimensions' ? { platforms: [{ value: 'openai', label: 'OpenAI', request_count: 100 }, { value: 'anthropic', label: 'Anthropic', request_count: 0 }], groups: [{ id: 1, name: 'Production group', platform: 'openai', request_count: 100 }, { id: 2, name: 'Research group', platform: 'openai', request_count: 0 }], models: [] }
        : endpoint === 'matrix' ? { coverage: fresh, group_by: 'platform_group', items: [{ platform: 'openai', group_id: 1, group_name: 'Production group', metrics, health, buckets: [] }] }
          : endpoint === 'errors' ? { coverage: fresh, items: [{ category: 'upstream_5xx', count: 10, rate: .1 }] } : { ...snapshot, coverage: fresh } } })
    })
    await page.goto('/admin/channels/monitor')
    const monitor = page.getByTestId('channel-overview')
    const box = async (target: Locator) => { const at = (await target.boundingBox())!; return [at.x, at.y, at.width, at.height].map(Math.round) }
    const shape = async () => ({
      settings: await box(monitor.getByRole('button', { name: '监控设置' })),
      score: await box(monitor.locator('.ag-star')), readings: await box(monitor.locator('.ag-figures')), trend: await box(monitor.locator('.monitor-trend')),
    })
    await expect(monitor.locator('.ag-star .ag-waiting').first()).toBeVisible()
    for (const filter of ['monitor-platform', 'monitor-group']) await expect(monitor.getByTestId(filter).locator('.select-trigger')).toBeDisabled()
    const waiting = await shape()
    answer()
    await expect(monitor.getByTestId('monitor-health')).toContainText('65')
    await expect(monitor.getByTestId('monitor-limits')).toHaveCount(0)
    await expect(monitor.locator('table').first().locator('tbody tr')).toContainText('需关注')
    expect(await shape()).toEqual(waiting)
    const frames = await monitor.locator('.ag-star, .ag-figures').evaluateAll(parts => new Set(parts.map(part => part.parentElement)).size)
    expect(frames, 'the score and its readings share one frame').toBe(1)
  })
}
