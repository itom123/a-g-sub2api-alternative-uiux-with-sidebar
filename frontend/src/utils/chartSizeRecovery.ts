import type { Chart } from 'chart.js'

const pending = new WeakSet<Chart>()

/** A throttled ResizeObserver can deliver an old size after its container has changed again. */
export function recoverChartSize(chart: Chart, size: { width: number; height: number }) {
  if (pending.has(chart)) return
  const parent = chart.canvas?.parentElement
  if (!parent || parent.clientWidth <= 0 || parent.clientHeight <= 0) return
  // Positive dimensions can be stale too (for example, a sidebar delivery after a viewport resize).
  // Use Chart.js's own box/aspect-ratio calculation rather than comparing with a parent's border box.
  const current = chart.platform.getMaximumSize(chart.canvas, undefined, undefined,
    chart.options.maintainAspectRatio ? chart.aspectRatio : undefined)
  if (current.width <= 0 || current.height <= 0) return
  if (Math.abs(current.width - size.width) <= 1 && Math.abs(current.height - size.height) <= 1) return
  pending.add(chart)
  requestAnimationFrame(() => {
    pending.delete(chart)
    // The chart can have been removed while this frame was waiting.
    if (!chart.canvas?.isConnected || !chart.ctx) return
    // No stale observer dimensions: Chart.js reads the current container itself.
    chart.resize()
  })
}
