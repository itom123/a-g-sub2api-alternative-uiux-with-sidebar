import { Chart, Tooltip, type Plugin, type CartesianScaleOptions, type Scale, type TooltipModel } from 'chart.js'
import { bindChartInspection, chartFollower } from './chartInspection'
import { chartTouch, readsByTouch } from './chartTouch'
import { i18n } from '@/i18n'
import { agSeriesColors, readAgChartPalette } from '@/composables/useAgChartPalette'
import { applyCompactAxes, remeasureCharts } from './chartCompactAxes'
import { recoverChartSize, settleDeferredResize } from './chartSizeRecovery'
import { createGutterGroup, fitGutter, fitValueLabels, leaveGutter, type GutterGroup } from './chartGutters'

const dashes = [[], [6, 4], [2, 3], [10, 3, 2, 3], [10, 3, 2, 3, 2, 3], [14, 4], [4, 3, 4, 8], [1, 3]]
const tooltipElements = new Map<Chart, HTMLDivElement>()
const releaseInspection = new WeakMap<Chart, () => void>()
const valueLabelFits = new WeakSet<(axis: Scale) => void>()

/** DOM tooltips escape the canvas bounds and keep long labels readable. */
function externalTooltip({ chart, tooltip }: { chart: Chart; tooltip: TooltipModel<'line'> }) {
  let element = tooltipElements.get(chart)
  // Under a finger the key or the list beside the plot reads the moment out, and the time stands on the axis.
  const touch = readsByTouch(chart)
  if (!tooltip.opacity || (touch && chartFollower(chart))) {
    if (element) element.hidden = true
    return
  }
  if (!element) {
    element = document.createElement('div')
    element.className = 'ag-chart-tooltip'
    element.setAttribute('role', 'tooltip')
    document.body.appendChild(element)
    tooltipElements.set(chart, element)
  }
  const keyboard = chart.canvas === document.activeElement && chart.canvas.matches(':focus-visible')
  element.setAttribute('aria-live', keyboard ? 'polite' : 'off')
  element.setAttribute('aria-atomic', 'true')
  element.replaceChildren()
  if (!touch) {
    const title = document.createElement('strong')
    title.textContent = tooltip.title.join(' · ')
    element.appendChild(title)
  }
  const addLine = (line: string, key?: unknown) => {
    const paragraph = document.createElement('p')
    // Series rows carry a short line in the series colour (a key, never a filled box); patterns have no key.
    if (typeof key === 'string' && key) {
      const swatch = document.createElement('i')
      swatch.className = 'ag-chart-tooltip-key'
      swatch.style.setProperty('--ag-key', key)
      paragraph.appendChild(swatch)
    }
    paragraph.appendChild(document.createTextNode(line))
    element!.appendChild(paragraph)
  }
  tooltip.beforeBody.forEach((line) => addLine(line))
  tooltip.body.forEach((body, index) => {
    body.before.forEach((line) => addLine(line))
    body.lines.forEach((line) => addLine(line, tooltip.labelColors[index]?.borderColor))
    body.after.forEach((line) => addLine(line))
  })
  for (const line of [...tooltip.afterBody, ...tooltip.footer]) addLine(line)
  element.hidden = false
  placeTooltip(chart, element, tooltip)
}

function placeTooltip(chart: Chart, element: HTMLDivElement, tooltip: Pick<TooltipModel<'line'>, 'caretX' | 'caretY'>) {
  const viewport = window.visualViewport
  const width = viewport?.width ?? window.innerWidth
  const height = viewport?.height ?? window.innerHeight
  const top = (viewport?.offsetTop ?? 0) + 12
  const left = (viewport?.offsetLeft ?? 0) + 12
  const bottom = top + height - 24
  const right = left + width - 24
  element.style.maxWidth = `${Math.max(0, Math.min(440, width - 24))}px`
  element.style.maxHeight = `${Math.max(0, height - 24)}px`
  const canvas = chart.canvas.getBoundingClientRect()
  const bounds = element.getBoundingClientRect()
  const x = canvas.left + tooltip.caretX
  const y = canvas.top + tooltip.caretY
  // Use space outside the plot first. On short screens, keep the selected point clear.
  const above = canvas.top - bounds.height - 8
  const below = canvas.bottom + 8
  // On a phone the key under the plot reads out the same moment, so the inspector opens above it there.
  const preferredTop = width < 768 && above >= top ? above
    : below + bounds.height <= bottom ? below : above >= top ? above
    : y + bounds.height + 16 <= bottom ? y + 16 : y - bounds.height - 16
  const preferredLeft = x + 16 + bounds.width <= right ? x + 16 : x - bounds.width - 16
  element.style.left = `${Math.max(left, Math.min(preferredLeft, right - bounds.width))}px`
  element.style.top = `${Math.max(top, Math.min(preferredTop, bottom - bounds.height))}px`
}

/** Patterns in the series ink distinguish areas without changing their values (the second channel). */
function pattern(ink: string, paper: string, index: number): CanvasPattern | string {
  // A solid series does not need an offscreen tile or a pattern object.
  if (index % 4 === 0) return ink
  const tile = document.createElement('canvas')
  tile.width = tile.height = 8
  const ctx = tile.getContext('2d')
  if (!ctx) return ink
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, 8, 8)
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = 1
  if (index % 4 === 1) {
    for (const offset of [-8, 0, 8]) {
      ctx.beginPath(); ctx.moveTo(offset, 8); ctx.lineTo(offset + 8, 0); ctx.stroke()
    }
  } else if (index % 4 === 2) {
    ctx.beginPath(); ctx.arc(4, 4, 1, 0, Math.PI * 2); ctx.fill()
  } else if (index % 4 === 3) {
    ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(4, 8); ctx.moveTo(0, 4); ctx.lineTo(8, 4); ctx.stroke()
  }
  return ctx.createPattern(tile, 'repeat') || ink
}

/**
 * The page's zone ink for single-series charts (DESIGN.md: one series takes the zone ink on a
 * zone page and plain ink on core pages).
 */
function zoneInk(chart: Chart, ink: string): string {
  const host = chart.canvas?.closest?.('[data-zone]') as HTMLElement | null
  if (!host || host.dataset.zone === 'core') return ink
  return getComputedStyle(host).getPropertyValue('--ag-zone').trim() || ink
}

/** 'x' or 'y' for a cartesian scale option, from its axis, position or id. */
function axisOf(id: string, scale: { axis?: string; position?: unknown }): 'x' | 'y' | 'r' {
  if (scale.axis === 'x' || scale.axis === 'y' || scale.axis === 'r') return scale.axis
  if (scale.position === 'left' || scale.position === 'right') return 'y'
  if (scale.position === 'top' || scale.position === 'bottom') return 'x'
  return id.startsWith('y') ? 'y' : id.startsWith('r') ? 'r' : 'x'
}

export function applyChartTheme(chart: Chart) {
  const styles = getComputedStyle(document.documentElement)
  const ink = styles.getPropertyValue('--ag-ink').trim() || '#000000'
  const paper = styles.getPropertyValue('--ag-paper').trim() || '#ffffff'
  const family = styles.getPropertyValue('--ag-font').trim() || 'Arial, sans-serif'
  // Type and space from the tokens (styles/ag-tokens.css): ticks and keys are captions, a title is body type, a tick
  // label stands 8px off its plot.
  const token = (name: string, fallback: number) => parseFloat(styles.getPropertyValue(name)) || fallback
  const caption = token('--ag-type-caption', 12)
  const palette = readAgChartPalette()
  const type = 'type' in chart.config ? chart.config.type : undefined
  const options = chart.config.options ||= {}
  options.color = ink
  options.font = { ...options.font, family, size: caption }
  // Recessive grid (owner, 5 December): a faint line for the value axis only; the category axis draws no lines
  // across the plot, so reading runs along the values rather than through a mesh. The baseline (the category axis) is
  // ink; the value axis is as soft as its grid, and neither draws tick stubs.
  const valueAxis = (options as { indexAxis?: string }).indexAxis === 'y' ? 'x' : 'y'
  for (const [id, scale] of Object.entries(options.scales || {})) {
    if (!scale) continue
    const axis = axisOf(id, scale as { axis?: string; position?: unknown })
    scale.ticks = { ...scale.ticks, color: ink, font: { family, size: caption }, ...(axis !== 'r' ? { padding: token('--ag-space-03', 8) } : {}) }
    scale.grid = { ...scale.grid, color: palette.grid, lineWidth: 1, ...(axis !== 'r' ? { drawTicks: false } : {}), ...(axis !== 'r' && axis !== valueAxis ? { drawOnChartArea: false } : {}) }
    // Narrow charts read fewer, shorter ticks (chartCompactAxes.ts).
    if (axis !== 'r' && scale.type !== 'radialLinear') applyCompactAxes(chart, scale as unknown as Record<string, unknown>, axis)
    if (scale.type !== 'radialLinear') {
      if (axis === 'y') {
        const own = scale.afterFit as ((axis: Scale) => void) | undefined
        if (!own || !valueLabelFits.has(own)) {
          const fit = (axis: Scale) => { own?.call(axis, axis); fitValueLabels(axis) }
          valueLabelFits.add(fit)
          Object.assign(scale, { afterFit: fit })
        }
      }
      const cartesian = scale as unknown as CartesianScaleOptions
      // No axis titles (owner, 5 December: "轴标题 ... taking too much space"): a rotated title costs the plot a
      // column at every width. The unit rides on the tick labels (¥, %, ms) or in the chart's heading and legend.
      Object.assign(scale, { border: { ...cartesian.border, color: axis === valueAxis ? palette.grid : ink, dash: [] }, title: { ...cartesian.title, display: false } })
    }
  }
  const plugins = options.plugins ||= {}
  {
    const legend = plugins.legend ||= {}
    legend.labels = { ...legend.labels, color: ink, font: { family, size: caption }, boxWidth: 20, boxHeight: 8 }
    if (type === 'line') Object.assign(legend.labels, { usePointStyle: true, pointStyle: 'line', pointStyleWidth: 64 })
    // No key is drawn on a canvas (owner, 7 December 2026: every diagram keeps the admin dashboard's separate array of
    // keys and values): a chart's key is components/charts/ChartKey.vue beside, above or below it, or its own table.
    legend.display = false
  }
  {
    plugins.tooltip = { ...plugins.tooltip, enabled: false, external: externalTooltip, backgroundColor: ink, titleColor: paper, bodyColor: paper,
      footerColor: paper, borderColor: paper, borderWidth: 1, cornerRadius: 0,
      titleFont: { family, size: caption }, bodyFont: { family, size: caption }, footerFont: { family, size: caption } }
  }
  if (plugins.title) plugins.title = { ...plugins.title, color: ink, font: { family, size: token('--ag-type-body', 14) } }
  const datasets = chart.data.datasets
  const single = datasets.length === 1
  const series = agSeriesColors(palette, Math.max(datasets.length, 4))
  // Slice textures repeat every four items. Retain them only for this update.
  const textures: (CanvasPattern | string)[] = []
  chart.data.datasets.forEach((dataset, index) => {
    const kind = dataset.type || type
    // Mixed chart dataset styling; leave callbacks, labels and data untouched.
    const style = dataset as unknown as Record<string, unknown>
    // A chart that encodes identity itself (agStyled, e.g. the multi-user activity chart) keeps its own strokes.
    if (style.agStyled) return
    const perItem = kind === 'doughnut' || kind === 'pie' || kind === 'polarArea'
    // A dataset may opt into a signal (agTone: 'crit' | 'warn') when its values mean a problem.
    const tone = style.agTone
    const colour = tone === 'crit' ? palette.crit : tone === 'warn' ? palette.warn : single && !perItem ? zoneInk(chart, ink) : series[index]!
    style.borderColor = perItem ? paper : colour
    style.borderWidth = kind === 'line' ? 2 : perItem ? 2 : 1
    style.hoverBorderColor = perItem ? paper : colour
    if (kind === 'line') {
      style.backgroundColor = paper
      style.borderDash = dashes[index % dashes.length]
      style.pointBackgroundColor = paper
      style.pointBorderColor = colour
      style.pointStyle = ['circle', 'rect', 'triangle', 'cross'][index % 4]
      style.pointRadius = dataset.data.length === 1 ? 3 : 0
      style.pointHoverRadius = 4
      style.fill = false
      style.tension = .15
    } else {
      style.backgroundColor = perItem
        // Past the four series colours a slice is ink with the share bars' pattern (solid, hatched, dotted, gridded),
        // never a light grey: owner, 6 December, the fifth group onward "混在了背景中" on white and on black.
        ? dataset.data.map((_, i) => (i < 4 ? series[i]! : (textures[i % 4] ??= pattern(ink, paper, i))))
        // A patterned series draws 1px lines, so it takes the line step of its colour (orange is darker on white).
        : pattern(!single && index > 0 && index < 4 && !tone ? palette.seriesLine[index] ?? colour : colour, paper, single ? 0 : index)
      style.hoverBackgroundColor = style.backgroundColor
      style.borderRadius = 0
      style.borderSkipped = false
    }
  })
}

const monochrome: Plugin = {
  id: 'ag-chart-theme',
  beforeInit: applyChartTheme,
  beforeUpdate: applyChartTheme,
  resize(chart, { size }) { recoverChartSize(chart, size) },
  // When a chart's animations end, apply a resize Chart.js held back during their last frame (chartSizeRecovery.ts).
  afterRender(chart) { settleDeferredResize(chart) },
  afterUpdate(chart) {
    if (!chart.data.labels?.length || !chart.getVisibleDatasetCount()) {
      releaseInspection.get(chart)?.()
      releaseInspection.delete(chart)
      return
    }
    if (releaseInspection.has(chart)) return
    const release = bindChartInspection(chart, i18n.global.t('common.chartNavigation'), (index) => {
      const name = timeGroupHost(chart)?.dataset.agTimeGroup
      const group = name && timeGroups.get(name)
      if (group) setTimeGroupLabel(name, group, index === null ? null : String(chart.data.labels?.[index]), chart)
    })
    if (release) releaseInspection.set(chart, release)
  },
  afterDestroy(chart) {
    releaseInspection.get(chart)?.()
    releaseInspection.delete(chart)
    tooltipElements.get(chart)?.remove()
    tooltipElements.delete(chart)
  },
  beforeDraw(chart) {
    // Point-style legends otherwise read point options and lose the line dashes.
    if ('type' in chart.config && chart.config.type === 'line') {
      for (const item of chart.legend?.legendItems || []) item.lineDash = dashes[(item.datasetIndex || 0) % dashes.length]
    }
    // Keep exported PNGs as readable as the on-screen chart in either theme.
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--ag-paper').trim() || '#ffffff'
    chart.ctx.save()
    chart.ctx.fillStyle = paper
    chart.ctx.fillRect(0, 0, chart.width, chart.height)
    chart.ctx.restore()
  }
}

/**
 * Linked time charts (owner, 5 December: charts that share a time axis read vertically, cross-referencing each
 * other). Charts inside one `[data-ag-time-group]` element get the same axis gutters, so a bucket sits at the same x
 * in every chart of the column, and hovering one chart marks that bucket in all of them: a dashed line, and the
 * points at that bucket lit. `data-ag-time-gutter` (left) and `data-ag-time-gutter-right` are each gutter's floor; the
 * gutter itself is the widest tick label any chart of the group measured (utils/chartGutters.ts), so a figure such as
 * `200.00M` is never cut at the canvas edge (owner, 7 December).
 */
interface TimeGroup { charts: Set<Chart>; label: string | null }
const timeGutters = new Map<string, { left: GutterGroup; right: GutterGroup }>()
function gutterGroups(name: string) {
  let groups = timeGutters.get(name)
  if (!groups) timeGutters.set(name, (groups = { left: createGutterGroup(), right: createGutterGroup() }))
  return groups
}
const timeGroups = new Map<string, TimeGroup>()
const timeGroupListeners = new Map<string, Set<(label: string | null) => void>>()
// Only charts along a time axis join a group; a doughnut in the same section is left alone.
const timeGroupHost = (chart: Chart) => {
  const type = 'type' in chart.config ? chart.config.type : undefined
  return type === 'line' || type === 'bar' ? chart.canvas?.closest?.('[data-ag-time-group]') as HTMLElement | null : null
}

function setTimeGroupLabel(name: string, group: TimeGroup, label: string | null, source?: Chart) {
  if (group.label === label) return
  group.label = label
  timeGroupListeners.get(name)?.forEach((listener) => listener(label))
  for (const member of group.charts) {
    // The hovered chart keeps its own hover state and tooltip; the others light the same bucket.
    if (member === source) { member.draw(); continue }
    const index = label === null ? -1 : (member.data.labels || []).findIndex((value) => String(value) === label)
    const active = index < 0 ? [] : member.data.datasets
      .map((_, datasetIndex) => ({ datasetIndex, index }))
      .filter(({ datasetIndex }) => member.isDatasetVisible(datasetIndex) && member.data.datasets[datasetIndex]?.data[index] != null)
    member.setActiveElements(active)
    member.draw()
  }
}

const timeLink: Plugin = {
  id: 'ag-time-link',
  beforeUpdate(chart) {
    const host = timeGroupHost(chart)
    if (!host) return
    const left = Number(host.dataset.agTimeGutter || 56)
    const right = Number(host.dataset.agTimeGutterRight || 0)
    const groups = gutterGroups(host.dataset.agTimeGroup || '')
    const options = chart.config.options ||= {}
    let hasRight = false
    for (const [id, scale] of Object.entries(options.scales || {})) {
      if (!scale || axisOf(id, scale as { axis?: string; position?: unknown }) !== 'y' || (scale as { display?: unknown }).display === false) continue
      const onRight = (scale as { position?: unknown }).position === 'right'
      hasRight ||= onRight
      Object.assign(scale, { afterFit: (axis: Scale) => fitGutter(onRight ? groups.right : groups.left, axis, onRight ? right : left) })
    }
    const layout = (options.layout ||= {}) as { padding?: unknown }
    const padding = typeof layout.padding === 'object' && layout.padding ? layout.padding as Record<string, number> : { top: Number(layout.padding) || 0, bottom: Number(layout.padding) || 0 }
    layout.padding = { ...padding, left: 0, right: hasRight ? 0 : right }
  },
  afterInit(chart) {
    const name = timeGroupHost(chart)?.dataset.agTimeGroup
    if (!name) return
    const group = timeGroups.get(name) || { charts: new Set<Chart>(), label: null }
    group.charts.add(chart)
    timeGroups.set(name, group)
  },
  afterEvent(chart, args) {
    const name = timeGroupHost(chart)?.dataset.agTimeGroup
    const group = name ? timeGroups.get(name) : undefined
    if (!group) return
    const { event } = args
    if (event.type === 'mouseout' || !args.inChartArea || event.x == null) { if (event.type === 'mouseout' || event.type === 'mousemove') setTimeGroupLabel(name!, group, null, chart); return }
    if (event.type !== 'mousemove' && event.type !== 'click') return
    const index = Math.round(Number(chart.scales.x?.getValueForPixel(event.x)))
    const label = chart.data.labels?.[index]
    setTimeGroupLabel(name!, group, label === undefined ? null : String(label), chart)
  },
  afterDatasetsDraw(chart) {
    const name = timeGroupHost(chart)?.dataset.agTimeGroup
    const group = name ? timeGroups.get(name) : undefined
    if (!group || group.label === null) return
    const index = (chart.data.labels || []).findIndex((value) => String(value) === group.label)
    if (index < 0 || !chart.scales.x) return
    const x = chart.scales.x.getPixelForValue(index)
    const { ctx, chartArea } = chart
    ctx.save()
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ag-ink').trim() || '#000000'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, chartArea.top); ctx.lineTo(Math.round(x) + 0.5, chartArea.bottom); ctx.stroke()
    ctx.restore()
  },
  afterDestroy(chart) {
    for (const [name, group] of timeGroups) {
      if (!group.charts.delete(chart)) continue
      if (!group.charts.size) timeGroups.delete(name)
    }
    for (const [name, groups] of timeGutters) {
      leaveGutter(groups.left, chart)
      leaveGutter(groups.right, chart)
      if (!groups.left.need.size && !groups.right.need.size) timeGutters.delete(name)
    }
  },
}

/** Follow the bucket a time group marks (null when the pointer leaves); returns the unsubscribe. */
export function onTimeGroupLabel(name: string, listener: (label: string | null) => void): () => void {
  const listeners = timeGroupListeners.get(name) || new Set()
  listeners.add(listener)
  timeGroupListeners.set(name, listeners)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) timeGroupListeners.delete(name)
  }
}

/** Test hook: the linked groups and the bucket each one marks. */
export function timeGroupState(): Record<string, { charts: number; label: string | null }> {
  return Object.fromEntries([...timeGroups].map(([name, group]) => [name, { charts: group.charts.size, label: group.label }]))
}

export function installChartTheme() {
  Chart.register(Tooltip, monochrome, timeLink, chartTouch)
  // Four physical pixels per CSS pixel keep fine strokes crisp on large phone displays.
  // Preserve explicit chart overrides and re-evaluate when a window moves to another display.
  Chart.defaults.set({ devicePixelRatio: ({ chart }: { chart: Chart }) => Math.min(2, chart.platform.getDevicePixelRatio()) })
  Chart.defaults.plugins.tooltip.enabled = false
  Chart.defaults.plugins.tooltip.external = externalTooltip
  const hideTooltips = (event: Event) => {
    for (const [chart, element] of tooltipElements) {
      if (element.hidden || event.target === chart.canvas) continue
      // What a finger marked stays marked, so its figures go with the plot.
      if (event.type !== 'pointerdown' && readsByTouch(chart) && chart.tooltip) placeTooltip(chart, element, chart.tooltip as TooltipModel<'line'>)
      else if (!readsByTouch(chart)) element.hidden = true
    }
  }
  window.addEventListener('scroll', hideTooltips, true)
  window.addEventListener('resize', hideTooltips)
  window.addEventListener('pointerdown', hideTooltips, true)
  // Tick widths measured in the fallback face are dropped once the self-hosted face has loaded.
  const remeasure = () => remeasureCharts(Object.values(Chart.instances))
  void document.fonts?.ready.then(remeasure)
  document.fonts?.addEventListener?.('loadingdone', remeasure)
  document.fonts?.addEventListener?.('loadingerror', remeasure)
  // Existing charts must redraw when the sidebar or public header changes theme.
  new MutationObserver(() => {
    for (const chart of Object.values(Chart.instances)) chart.update('none')
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
}
