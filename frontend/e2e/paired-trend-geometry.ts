import { expect, type Page } from '@playwright/test'
import type { ComparisonCanvas } from '../src/components/charts/trendComparison'

export async function readPairedGeometry(page: Page) {
  // The spending chart stands on the page, the token chart under its tab: two charts, one pair (open the tab first).
  return page.getByTestId('account-insights-charts').locator('canvas').evaluateAll(canvases => canvases.map(canvas => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected a trend canvas')
    const chart = (canvas as ComparisonCanvas).accountTrendChart
    if (!chart?.data.labels) throw new Error('Native Chart.js instance is not ready')
    const bounds = canvas.getBoundingClientRect()
    const scaleX = bounds.width / chart.width
    const scaleY = bounds.height / chart.height
    const area = chart.chartArea
    const maximum = chart.platform.getMaximumSize(canvas, undefined, undefined,
      chart.options.maintainAspectRatio ? chart.aspectRatio : undefined)
    return {
      // resize() may still be queued behind the current animation. Matching old
      // axes do not prove that this pending delivery has been applied/recovered.
      pendingResize: '_resizeBeforeDraw' in chart && Boolean(chart._resizeBeforeDraw),
      currentSize: Math.abs(chart.width - maximum.width) <= 1 && Math.abs(chart.height - maximum.height) <= 1,
      left: bounds.left + area.left * scaleX,
      right: bounds.left + area.right * scaleX,
      topInset: area.top * scaleY,
      bottomInset: (chart.height - area.bottom) * scaleY,
      height: (area.bottom - area.top) * scaleY,
      buckets: chart.data.labels.map((label, index) => ({ label, x: bounds.left + chart.scales.x.getPixelForValue(index) * scaleX })),
      ticks: chart.scales.x.ticks.map(tick => ({ value: tick.value, x: chart.scales.x.getPixelForValue(tick.value) * scaleX })),
      yTicks: chart.scales.y.ticks.map(tick => (chart.scales.y.getPixelForValue(tick.value) - area.top) * scaleY),
    }
  }))
}

export async function assertPairedGeometry(page: Page) {
  let settled: Awaited<ReturnType<typeof readPairedGeometry>> | undefined
  await expect.poll(async () => {
    try {
      const [a, b] = await readPairedGeometry(page)
      if (!a || !b || a.pendingResize || b.pendingResize || !a.currentSize || !b.currentSize
        || a.right - a.left < 100 || b.right - b.left < 100 || a.height < 100 || b.height < 100 || a.buckets.length !== b.buckets.length) return false
      // A resize updates the canvas and axes in separate callbacks. Wait for the whole native layout,
      // including bucket/tick positions, rather than accepting temporarily matching old chart areas.
      const bounds = ['left', 'right', 'topInset', 'bottomInset', 'height'] as const
      const aligned = bounds.every(key => Math.abs(a[key] - b[key]) <= 1)
        && a.ticks.length === b.ticks.length
        && a.ticks.every((tick, index) => tick.value === b.ticks[index].value)
        && a.yTicks.length === b.yTicks.length
        && a.yTicks.every((value, index) => Math.abs(value - b.yTicks[index]) <= 1)
        && a.buckets.every((bucket, index) => bucket.label === b.buckets[index].label && Math.abs(bucket.x - b.buckets[index].x) <= 1)
      if (aligned) settled = [a, b]
      return aligned
    } catch { return false }
  }).toBe(true)
  // Validate and report the exact snapshot that satisfied the barrier. A fresh
  // read here can observe the next observer/animation frame instead.
  const [a, b] = settled!
  expect(a.ticks.map(tick => tick.value)).toEqual(b.ticks.map(tick => tick.value))
  expect(a.yTicks).toHaveLength(b.yTicks.length)
  a.yTicks.forEach((value, index) => expect(Math.abs(value - b.yTicks[index])).toBeLessThanOrEqual(1))
  a.buckets.forEach((bucket, index) => {
    expect(bucket.label).toBe(b.buckets[index].label)
    expect(Math.abs(bucket.x - b.buckets[index].x)).toBeLessThanOrEqual(1)
  })
  return { cost: a, tokens: b }
}
