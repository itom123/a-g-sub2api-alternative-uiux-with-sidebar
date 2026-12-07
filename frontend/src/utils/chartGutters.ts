import type { Chart, Scale } from 'chart.js'

/**
 * Shared value-axis gutters for charts that must line up (owner, 7 December 2026: the Y digits of the top diagram were
 * "cut, blocked"; fix it across every diagram). Linked charts used to force one fixed 56px gutter, and `200.00M` in
 * JetBrains Mono needs about 71px (tick 8 + label 50 + padding 2 × 6), so the leading digits were drawn off the canvas.
 *
 * A gutter group now takes each member's own measured axis width (Chart.js has just fitted the labels in the face that
 * is drawn) and gives every member the widest, never less than the group's floor. When a member needs more room than
 * the others were given, the others lay out again once; widths depend only on each chart's own labels, so this settles
 * in one round. The gutter never takes more than 40% of a chart, so a tiny canvas still has a plot (no NaN collapse).
 */
export interface GutterGroup {
  /** Each member's measured need, in CSS pixels. */
  need: Map<Chart, number>
  /** The width last given to the members. */
  applied: number
}

export function createGutterGroup(): GutterGroup {
  return { need: new Map(), applied: 0 }
}

const pending = new WeakSet<Chart>()

function relayout(chart: Chart) {
  if (pending.has(chart)) return
  pending.add(chart)
  const run = () => {
    pending.delete(chart)
    // The chart may have been destroyed or detached while waiting.
    if (!chart.canvas?.isConnected || !chart.ctx) return
    chart.update('none')
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
  else setTimeout(run, 0)
}

/** The widest member's need, at least `floor`, and at most 40% of this chart's width. */
export function gutterWidth(group: GutterGroup, floor: number, chartWidth: number): number {
  const widest = Math.max(floor, ...group.need.values())
  return chartWidth > 0 ? Math.min(widest, Math.max(floor, Math.floor(chartWidth * 0.4))) : widest
}

/**
 * An `afterFit` for a value axis in a group: records this chart's measured width and applies the group's.
 * Call it from the scale's `afterFit` (the axis width Chart.js computed is still on `axis.width`).
 */
export function fitGutter(group: GutterGroup, axis: Scale, floor: number) {
  const chart = axis.chart
  const measured = Number.isFinite(axis.width) ? Math.ceil(axis.width) : 0
  group.need.set(chart, measured)
  const width = gutterWidth(group, floor, chart.width)
  axis.width = width
  if (width !== group.applied) {
    group.applied = width
    for (const other of group.need.keys()) if (other !== chart) relayout(other)
  }
}

/** Forget a destroyed chart, so a narrower group can shrink again. */
export function leaveGutter(group: GutterGroup, chart: Chart) {
  group.need.delete(chart)
}
