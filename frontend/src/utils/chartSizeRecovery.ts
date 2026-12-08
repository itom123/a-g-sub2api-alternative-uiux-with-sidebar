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

const settling = new WeakSet<Chart>()

/**
 * Chart.js (4.5) holds a resize that arrives while a chart animates (`_resizeBeforeDraw`) and applies it at the next
 * draw. On an animation's last frame the finished item is still listed, so the chart counts as animating and the
 * resize is held; the next frame drops the item without drawing, and nothing applies it: the chart keeps its old
 * size inside a container that has grown (seen in CI on 8 December 2026: one of the paired dashboard charts kept its
 * 1440px layout after the window grew to 1920px, while its pair resized). Called when a chart's animations end
 * (`afterRender`), this applies a resize left waiting, on the next frame, through Chart.js's own draw.
 */
export function settleDeferredResize(chart: Chart) {
  const held = (chart as Chart & { _resizeBeforeDraw?: { width: number; height: number } | null })._resizeBeforeDraw
  if (!held || settling.has(chart)) return
  settling.add(chart)
  requestAnimationFrame(() => {
    settling.delete(chart)
    // The chart can have been removed, or a later draw may already have applied it.
    if (!chart.canvas?.isConnected || !chart.ctx) return
    if (!(chart as Chart & { _resizeBeforeDraw?: unknown })._resizeBeforeDraw) return
    chart.draw()
  })
}
