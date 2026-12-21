// Value-axis labels are never cut (owner, 7 December 2026: "the digit on the Y axis for top diagram is no longer clear
// and cut, blocked … fixed across all diagrams"). Reads Chart.js's own measurements in the page: each value axis must be
// at least as wide as its widest tick label plus its padding and tick, start inside the canvas, and linked charts must
// share one gutter; every plot area stays finite. Checked with figures past 200M, through a resize and back.
import { test, expect, type Page } from '@playwright/test'
import { prepare, response as fixtureResponse } from './fixtures'

const ok = (data: unknown) => ({ json: { code: 0, data } })
const hours = Array.from({ length: 24 }, (_, hour) => `2026-12-06 ${String(hour).padStart(2, '0')}:00`)
const wave = (hour: number, peak: number, at: number, width = 3) => Math.round(peak * Math.exp(-((hour - at) ** 2) / (2 * width * width)))
const bigTrend = hours.map((date, hour) => {
  const read = wave(hour, 205_000_000, 15) + wave(hour, 82_000_000, 3, 1.5) + 2_500_000
  const input = wave(hour, 9_200_000, 15) + 400_000
  return { date, requests: 40 + hour, input_tokens: input, output_tokens: 60_000, cache_creation_tokens: 120_000, cache_read_tokens: read, total_tokens: input + read + 180_000, cost: read / 2_000_000, actual_cost: read / 2_400_000 }
})

interface AxisReport { chart: string; axis: string; width: number; need: number; left: number; group: string | null }

async function axes(page: Page): Promise<{ axes: AxisReport[]; finite: boolean }> {
  return page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => /chart__js\.js|chart\.js\/dist\/chart\.js/.test(name))
    if (!url) return { axes: [], finite: true }
    const { Chart } = await import(/* @vite-ignore */ url)
    let finite = true
    const out: AxisReport[] = []
    for (const chart of Object.values(Chart.instances) as Array<any>) {
      if (!chart.canvas?.isConnected) continue
      const area = chart.chartArea
      if (area && ![area.left, area.right, area.top, area.bottom].every(Number.isFinite)) finite = false
      const name = chart.canvas.closest('[data-testid]')?.getAttribute('data-testid') ?? chart.canvas.closest('section,div[class]')?.className ?? 'chart'
      for (const scale of Object.values(chart.scales) as Array<any>) {
        if (scale.axis !== 'y' || scale.options.display === false || !scale.ticks?.length) continue
        const font = scale.options.ticks?.font ?? chart.options.font
        const context = chart.ctx
        context.save()
        context.font = `${font?.style ?? 'normal'} ${font?.weight ?? 400} ${font?.size ?? 12}px ${font?.family ?? chart.options.font?.family ?? 'sans-serif'}`
        const widest = Math.max(0, ...scale.ticks.flatMap((tick: any) => (Array.isArray(tick.label) ? tick.label : [tick.label]).map((label: unknown) => context.measureText(String(label ?? '')).width)))
        context.restore()
        const tick = scale.options.grid?.drawTicks === false ? 0 : (scale.options.grid?.tickLength ?? 8)
        const need = widest + (scale.options.ticks?.padding ?? 3) + tick
        out.push({ chart: String(name).slice(0, 60), axis: scale.id, width: scale.width, need, left: scale.left, group: chart.canvas.closest('[data-ag-time-group]')?.getAttribute('data-ag-time-group') ?? null })
      }
    }
    return { axes: out, finite }
  })
}

test('narrow charts retain long signed decimal ticks after an enlarged fallback font', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await page.setViewportSize({ width: 390, height: 900 })
  await page.route('**/api/v1/admin/dashboard/snapshot-v2**', route => route.fulfill(ok({ ...(fixtureResponse('/admin/dashboard/snapshot-v2') as object), trend: bigTrend, granularity: 'hour' })))
  await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })
  await expectReadable(page)
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map(entry => entry.name).find(name => /chart__js\.js|chart\.js\/dist\/chart\.js/.test(name))!
    const { Chart } = await import(/* @vite-ignore */ url)
    // The production theme intentionally reapplies its font and compact format on beforeUpdate.
    // Apply this stress case after that hook, so it actually draws the enlarged, full tick strings.
    Chart.register({ id: 'fixture-enlarged-value-labels', beforeLayout(chart: any) {
      for (const scale of Object.values(chart.scales) as any[]) {
        if (scale.axis !== 'y' || scale.options.display === false) continue
        scale.options.ticks.font = { family: 'Georgia, serif', size: 18, weight: 'bold' }
        scale.options.ticks.callback = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        scale.options.afterTickToLabelConversion = undefined
      }
    } })
    const fixture = document.createElement('div')
    fixture.dataset.testid = 'standalone-value-axis'
    fixture.style.cssText = 'width:280px;max-width:100%;height:200px'
    const canvas = document.createElement('canvas')
    canvas.width = 280
    canvas.height = 200
    fixture.append(canvas)
    document.getElementById('app')!.append(fixture)
    // This chart deliberately has no linked-time host or component-specific gutter.
    new Chart(canvas, { type: 'line', data: { labels: ['A', 'B'], datasets: [{ data: [1, 2] }] }, options: { responsive: false, animation: false } })
    for (const chart of Object.values(Chart.instances) as any[]) {
      for (const scale of Object.values(chart.scales) as any[]) {
        if (scale.axis !== 'y' || scale.options.display === false) continue
        const options = chart.options.scales[scale.id]
        options.min = -250_000_000.25
        options.max = 250_000_000.25
      }
      chart.update('none')
    }
  })
  await page.screenshot({ path: info.outputPath('axis-font-narrow.png'), fullPage: true })
  const changed = await expectReadable(page)
  expect(changed.axes.some(axis => axis.chart === 'standalone-value-axis')).toBe(true)
  expect(changed.axes.some(axis => axis.need > 120)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

async function expectReadable(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  const report = await axes(page)
  expect(report.finite, 'every plot area is finite').toBe(true)
  expect(report.axes.length, 'value axes found').toBeGreaterThan(0)
  for (const axis of report.axes) {
    expect(axis.width, `${axis.chart} ${axis.axis} holds its widest label`).toBeGreaterThanOrEqual(axis.need - 1)
    if (axis.axis === 'y') expect(axis.left, `${axis.chart} ${axis.axis} starts inside the canvas`).toBeGreaterThanOrEqual(-0.5)
  }
  // Linked charts keep one gutter, so a bucket sits at the same x in each.
  const groups = new Map<string, Set<number>>()
  for (const axis of report.axes.filter((a) => a.group && a.axis === 'y')) groups.set(axis.group!, (groups.get(axis.group!) ?? new Set()).add(Math.round(axis.width)))
  for (const [group, widths] of groups) expect([...widths], `${group} shares one gutter`).toHaveLength(1)
  return report
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} admin dashboard: 200M tick labels fit their linked gutter, through a resize`, async ({ page }, info) => {
    await prepare(page, theme, true, 'admin', 'zh')
    await page.route('**/api/v1/admin/dashboard/snapshot-v2**', (route) => route.fulfill(ok({ ...(fixtureResponse('/admin/dashboard/snapshot-v2') as object), trend: bigTrend, granularity: 'hour' })))
    await page.goto('/admin/dashboard', { waitUntil: 'networkidle' })
    const report = await expectReadable(page)
    // On a wide chart these figures print in full (200.00M) and need more than the old fixed 56px; a phone's compact axes
    // print 200M, which fits either way.
    if (info.project.name === 'desktop') expect(report.axes.some((axis) => axis.need > 56), 'the figures need more than the old 56px gutter').toBe(true)
    const size = page.viewportSize()!
    await page.setViewportSize({ width: Math.max(360, Math.round(size.width * 0.7)), height: size.height })
    await expectReadable(page)
    await page.setViewportSize(size)
    await expectReadable(page)
  })

  test(`${theme} customer dashboard: the paired charts' labels fit one shared gutter`, async ({ page }) => {
    await prepare(page, theme, true, 'user', 'en')
    const days = Array.from({ length: 14 }, (_, day) => ({ ...bigTrend[(day * 5) % 24]!, date: new Date(Date.UTC(2026, 10, 18 + day)).toISOString().slice(0, 10), actual_cost: 1180.5 + day * 7900.25 }))
    await page.route('**/api/v1/usage/dashboard/snapshot-v2**', (route) => route.fulfill(ok({ ...(fixtureResponse('/usage/dashboard/snapshot-v2') as object), trend: days, granularity: 'day' })))
    await page.goto('/dashboard', { waitUntil: 'networkidle' })
    const report = await expectReadable(page)
    const pair = report.axes.filter((axis) => axis.chart.includes('account'))
    expect(new Set(pair.map((axis) => Math.round(axis.width))).size, 'spend and token charts share one gutter').toBeLessThanOrEqual(1)
  })
}
