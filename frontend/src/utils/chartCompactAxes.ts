import type { Chart, Scale } from 'chart.js'
import { toFont } from 'chart.js/helpers'

/**
 * Compact axes on narrow charts (owner, 7 December 2026: "the data display for x and y for phone view shall be way
 * more succinct, same applies to small resolution views"). Below COMPACT_WIDTH a chart's axes carry fewer ticks and
 * shorter labels, whatever the page's own tick callback printed:
 *   numbers   200.00M → 200M, 1.20K → 1.2K, 12,345 → 12.3K, ¥12.50 → ¥12.5 (the unit and the sign stay);
 *   times     "12-05 14:00" → "14:00", with the date as a second line on the first tick and wherever the day turns;
 *   dates     "2026-12-05" → "12-05";
 *   names     longer than 12 characters end in "…".
 * Wider charts are left exactly as their pages draw them.
 */
export const COMPACT_WIDTH = 640
const X_TICKS = 4
const Y_TICKS = 5
const NAME_MAX = 12

const SUFFIX: Record<string, number> = { '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/** At most three significant figures, no trailing zeros, K/M/B/T from a thousand up. */
export function compactNumber(value: number): string {
  const size = Math.abs(value)
  if (size > 0 && size < 1) return trimZeros(value.toPrecision(3))
  if (size < 1000) return trimZeros(value.toFixed(size >= 100 ? 0 : size >= 10 ? 1 : 2))
  const units: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [unit, name] of units) {
    if (size < unit) continue
    const scaled = value / unit
    const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2
    // 999.6K rounds up into the next unit.
    if (Math.abs(Number(scaled.toFixed(digits))) >= 1000 && name !== 'T') return compactNumber(Math.sign(value) * 1000 * unit)
    return `${trimZeros(scaled.toFixed(digits))}${name}`
  }
  return String(value)
}

const DATE_TIME = /^(?:\d{4}-)?(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/
const DATE_ONLY = /^\d{4}-(\d{2})-(\d{2})$/
const NUMBER = /^([^\d\s.-]*)(-?)([\d,]*\.?\d+)\s?([KMBT]?)(.*)$/

export interface CompactTime { time: string; day: string }

/** "12-05 14:00" (with or without the year) as its time and its day, or null for anything else. */
export function splitDateTime(label: string): CompactTime | null {
  const match = DATE_TIME.exec(label.trim())
  return match ? { time: `${match[3]}:${match[4]}`, day: `${match[1]}-${match[2]}` } : null
}

function shorten(text: string): string {
  return text.length > NAME_MAX ? `${text.slice(0, NAME_MAX - 1)}…` : text
}

/** One label made short; times are handled by the axis (they need their neighbours to place the day). */
export function compactLabel(label: string): string {
  const text = label.trim()
  const date = DATE_ONLY.exec(text)
  if (date) return `${date[1]}-${date[2]}`
  const number = NUMBER.exec(text)
  if (number) {
    const [, prefix, sign, digits, suffix, unit] = number
    // A unit such as "ms" or "%" stays as written, only without trailing zeros.
    if (unit && !suffix) return shorten(`${prefix}${sign}${trimZeros(digits!)}${unit}`)
    const value = Number(digits!.replace(/,/g, '')) * SUFFIX[suffix!]!
    if (Number.isFinite(value)) return shorten(`${prefix}${compactNumber(sign ? -value : value)}${unit}`)
  }
  return shorten(text)
}

type TickLabel = string | string[] | number | null | undefined
interface CompactTick { label?: TickLabel; agTime?: CompactTime }

export function isCompact(chart: Pick<Chart, 'width'> | undefined): boolean {
  const width = Number(chart?.width)
  return width > 0 && width < COMPACT_WIDTH
}

/** Times keep the hour on every tick and add the day under the first tick and each tick where the day turns. */
function placeDays(ticks: CompactTick[]) {
  let day: string | null = null
  for (const tick of ticks) {
    if (!tick.agTime) { day = null; continue }
    tick.label = tick.agTime.day === day ? tick.agTime.time : [tick.agTime.time, tick.agTime.day]
    day = tick.agTime.day
  }
}

/** Scale hook: shortens the labels the page's callback produced (narrow charts only). */
export function compactTickLabels(axis: Scale) {
  if (!isCompact(axis.chart)) return
  const ticks = axis.ticks as CompactTick[]
  for (const tick of ticks) {
    if (typeof tick.label === 'number') tick.label = compactNumber(tick.label)
    if (typeof tick.label !== 'string') continue
    const time = splitDateTime(tick.label)
    if (time) {
      tick.agTime = time
      tick.label = time.time
    } else {
      tick.label = compactLabel(tick.label)
    }
  }
}

/**
 * Scale hook (x axes): once auto-skip has chosen the ticks that are drawn, the day goes under the first one and each
 * one where the day turns, and the axis grows by that line. Chart.js has no option hook after the skip itself; fit
 * runs right after it, on every layout pass.
 */
export function compactTickDays(axis: Scale) {
  if (!isCompact(axis.chart)) return
  const ticks = axis.ticks as CompactTick[]
  placeDays(ticks)
  if (ticks.some((tick) => Array.isArray(tick.label))) {
    axis.height += toFont((axis.options as { ticks?: { font?: object } }).ticks?.font as never).lineHeight
  }
}

const originalLimits = new WeakMap<object, number | undefined>()

/**
 * Called from the chart theme on every update: hooks the label passes onto each cartesian scale and, while the chart
 * is narrow, lowers the tick count (the page's own limit comes back when the chart is wide again).
 */
export function applyCompactAxes(chart: Chart, scale: Record<string, unknown>, axis: 'x' | 'y') {
  const ticks = (scale.ticks ||= {}) as { maxTicksLimit?: number }
  if (!originalLimits.has(scale)) originalLimits.set(scale, ticks.maxTicksLimit)
  const own = originalLimits.get(scale)
  if (scale.afterTickToLabelConversion === undefined || scale.afterTickToLabelConversion === compactTickLabels) scale.afterTickToLabelConversion = compactTickLabels
  if (axis === 'x' && (scale.afterFit === undefined || scale.afterFit === compactTickDays)) scale.afterFit = compactTickDays
  const limit = axis === 'x' ? X_TICKS : Y_TICKS
  ticks.maxTicksLimit = isCompact(chart) ? Math.min(own ?? limit, limit) : own
}

/**
 * Chart.js measures every tick label once per font and keeps the width; a label measured before the self-hosted face
 * arrived keeps the fallback face's width, so axes clip and labels overlap once the face draws. When fonts finish
 * loading, every chart forgets those widths and lays out again.
 */
export function remeasureCharts(charts: Iterable<Chart>) {
  for (const chart of charts) {
    for (const scale of Object.values(chart.scales || {})) {
      const measured = scale as unknown as { _longestTextCache?: object; _labelSizes?: unknown }
      measured._longestTextCache = {}
      measured._labelSizes = null
    }
    chart.update('none')
  }
}
