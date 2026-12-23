import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import type { Chart, Plugin } from 'chart.js'
import { followChartInspection } from '@/utils/chartInspection'
import { onTimeGroupLabel } from '@/utils/chartTheme'

/**
 * Chart keys (owner, 7 December 2026: every diagram's legend follows the admin dashboard's separate array of series,
 * keys and values, not a legend drawn on the canvas or a row of buttons over it). A key is a table or an array of
 * cells beside or above the plot (ChartKey.vue); this link tells it what the chart actually drew.
 *
 *   styles   each dataset's colour and dash as drawn, after the AG chart theme has set them (so a swatch can never
 *            disagree with its line);
 *   focus    the bucket under the pointer, for values that follow the hover (null for the range);
 *   hidden   the series the reader switched off; they stay off when the data refreshes.
 */
export interface KeyStyle {
  colour: string
  /** The line's dash as drawn ([] is solid). */
  dash: number[]
  /** A filled series (bars, slices) shows a filled square instead of a line. */
  fill: boolean
  hidden: boolean
}

export interface ChartKeyLink {
  plugin: Plugin
  styles: { value: KeyStyle[] }
  focus: { value: number | null }
  hidden: { value: Set<number> }
  toggle: (index: number) => void
  /** Sets the focus from outside (a keyboard, or another chart of the same time group). */
  setFocus: (index: number | null) => void
}

function styleOf(chart: Chart, index: number): KeyStyle {
  const dataset = chart.data.datasets[index] as unknown as Record<string, unknown>
  const type = (dataset.type as string | undefined) ?? ('type' in chart.config ? String(chart.config.type) : 'line')
  const border = dataset.borderColor
  const background = dataset.backgroundColor
  const colour = typeof border === 'string' && border && type === 'line' ? border
    : typeof background === 'string' && background ? background
      : typeof border === 'string' ? border : ''
  return { colour, dash: Array.isArray(dataset.borderDash) ? (dataset.borderDash as number[]) : [], fill: type !== 'line', hidden: !chart.isDatasetVisible(index) }
}

export function useChartKey(options: { followHover?: boolean } = {}): ChartKeyLink {
  const styles = shallowRef<KeyStyle[]>([])
  const focus = ref<number | null>(null)
  const hidden = shallowRef<Set<number>>(new Set())
  let chart: Chart | null = null
  const read = (target: Chart) => {
    const next = target.data.datasets.map((_, index) => styleOf(target, index))
    if (JSON.stringify(next) !== JSON.stringify(styles.value)) styles.value = next
  }
  const plugin: Plugin = {
    id: 'ag-chart-key',
    // Hidden series are part of the data, so a refreshed dataset stays hidden and the axes leave it out.
    beforeUpdate(target) {
      target.data.datasets.forEach((dataset, index) => { (dataset as { hidden?: boolean }).hidden = hidden.value.has(index) })
    },
    afterInit(target) {
      chart = target
      if (options.followHover) followChartInspection(target, index => { focus.value = index })
    },
    afterUpdate(target) {
      chart = target
      read(target)
    },
    afterEvent(target, args) {
      if (!options.followHover) return
      const { event, inChartArea } = args
      if (event.type === 'mouseout' || (event.type === 'mousemove' && !inChartArea)) {
        if (focus.value !== null) focus.value = null
        return
      }
      if ((event.type !== 'mousemove' && event.type !== 'click') || event.x == null || !target.scales.x) return
      const count = target.data.labels?.length ?? 0
      const index = Math.round(Number(target.scales.x.getValueForPixel(event.x)))
      const next = Number.isFinite(index) && count > 0 ? Math.min(count - 1, Math.max(0, index)) : null
      if (next !== focus.value) focus.value = next
    },
    afterDestroy(target) {
      followChartInspection(target)
      if (chart === target) chart = null
    },
  }
  return {
    plugin,
    styles,
    focus,
    hidden,
    toggle(index: number) {
      const next = new Set(hidden.value)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      hidden.value = next
      chart?.update('none')
    },
    setFocus(index: number | null) { focus.value = index },
  }
}

/** A row of a key: what the reader sees for one series. */
export interface ChartKeyRow {
  key: string
  label: string
  /** The value shown: the range's figure, or the focused bucket's. */
  value: string
  share?: string
  /** As drawn (from `useChartKey().styles`), or a series ink for keys of charts drawn elsewhere. */
  colour: string
  dash?: number[]
  fill?: boolean
  hidden?: boolean
  /** False keeps a row out of the toggles (a single series, or one that must stay). */
  toggle?: boolean
  /** A signal series (an error or a limit) is named with its icon as well as its colour. */
  tone?: 'warn' | 'crit'
}

export interface ChartKeySection {
  key: string
  /** Read by assistive technology for the list; shown on later sections' heads. */
  title: string
  /** The head of the value column ("Token", "金额", "平均"). */
  valueLabel: string
  shareLabel?: string
  rows: ChartKeyRow[]
}

/** Sum of a dataset's finite values (a range total), or the value at `focus`. */
export function figureOf(values: Array<number | null | undefined>, focus: number | null): number {
  if (focus !== null) {
    const value = Number(values[focus])
    return Number.isFinite(value) ? value : 0
  }
  return values.reduce<number>((sum, value) => sum + (Number.isFinite(Number(value)) ? Number(value) : 0), 0)
}

/** Mean of a dataset's finite values (a rate over the range), or the value at `focus`. */
export function meanOf(values: Array<number | null | undefined>, focus: number | null): number | null {
  if (focus !== null) {
    const value = Number(values[focus])
    return Number.isFinite(value) ? value : null
  }
  // A gap (null) is no reading, not a zero: it stays out of the mean.
  const finite = values.filter((value) => value !== null && value !== undefined).map(Number).filter(Number.isFinite)
  return finite.length ? finite.reduce((sum, value) => sum + value, 0) / finite.length : null
}

/** "12.3%" of a total, or "—" when there is nothing to share. */
export function shareText(value: number, total: number): string {
  return total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '—'
}

/** The SVG dash attribute for a drawn dash ([] → solid). */
export function dashAttribute(dash: number[] | undefined): string | undefined {
  return dash && dash.length ? dash.join(' ') : undefined
}

/**
 * Key rows for a chart's datasets as drawn: each dataset's label, its drawn ink and dash, its figure (`sum` for counts,
 * `mean` for rates, at the focused bucket when there is one) and whether the reader switched it off.
 */
export function datasetRows(
  datasets: Array<{ label?: string; data: unknown[] }>,
  link: Pick<ChartKeyLink, 'styles' | 'hidden'>,
  focus: number | null,
  format: (value: number | null, index: number) => string,
  mode: (index: number) => 'sum' | 'mean' = () => 'sum',
  note?: (index: number) => string | undefined,
): ChartKeyRow[] {
  return datasets.map((dataset, index) => {
    const values = (dataset.data ?? []) as Array<number | null | undefined>
    const figure = mode(index) === 'mean' ? meanOf(values, focus) : figureOf(values, focus)
    const style = link.styles.value[index]
    return {
      key: String(index),
      label: dataset.label ?? '',
      value: format(figure, index),
      share: note?.(index),
      colour: style?.colour || 'var(--ag-ink)',
      dash: style?.dash ?? [],
      fill: style?.fill ?? false,
      hidden: link.hidden.value.has(index),
      toggle: datasets.length > 1,
    }
  })
}

/**
 * The bucket a key follows: the time its chart's group marks (a hover in any linked chart), else its own pointer.
 * `root` is any element inside the chart's card.
 */
export function useKeyFocus(root: Ref<HTMLElement | null>, labels: () => string[], link: Pick<ChartKeyLink, 'focus'>) {
  const groupLabel = ref<string | null>(null)
  let stop: (() => void) | null = null
  watch(root, (element) => {
    stop?.()
    stop = null
    const group = element?.closest<HTMLElement>('[data-ag-time-group]')?.dataset.agTimeGroup
    if (group) stop = onTimeGroupLabel(group, (label) => { groupLabel.value = label })
  }, { immediate: true })
  onBeforeUnmount(() => stop?.())
  return computed<number | null>(() => {
    if (groupLabel.value !== null) {
      const index = labels().indexOf(groupLabel.value)
      if (index >= 0) return index
    }
    return link.focus.value
  })
}
