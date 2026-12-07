import type { Chart } from 'chart.js'

const pending = new WeakSet<Chart>()

/** A throttled ResizeObserver can deliver an old zero size after its container has recovered. */
export function recoverChartSize(chart: Chart, size: { width: number; height: number }) {
  if ((size.width > 0 && size.height > 0) || pending.has(chart)) return
  const parent = chart.canvas?.parentElement
  if (!parent || parent.clientWidth <= 0 || parent.clientHeight <= 0) return
  pending.add(chart)
  requestAnimationFrame(() => {
    pending.delete(chart)
    // The chart can have been removed while this frame was waiting.
    if (!chart.canvas?.isConnected || !chart.ctx) return
    // No stale observer dimensions: Chart.js reads the current container itself.
    chart.resize()
  })
}
