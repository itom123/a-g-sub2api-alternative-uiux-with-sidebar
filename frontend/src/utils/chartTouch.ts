import type { Chart, ChartEvent, Plugin } from 'chart.js'
import { i18n } from '@/i18n'
import { iconPaths } from '@/components/icons/iconPaths'
import { chartFollower } from './chartInspection'

/**
 * Reading a chart with a finger (owner, 25 December 2026: "hard to both HOLD and SEE with fingers on the screen").
 *
 *   tap                 marks that moment, and it stays marked after the finger has gone;
 *   drag to the side    walks through the moments; up and down still scrolls the page;
 *   ‹ and ›             go one moment on, where a fingertip is wider than the points are apart;
 *   tap it again, or anywhere outside the chart's room, and the mark goes.
 *
 * The time and its two steps take the place of the axis labels, below the finger's plot. The figures stand where the
 * mouse puts them (the chart's key, its list or its inspector), because a mark is the same event a resting mouse sends:
 * no chart needs code of its own.
 */
interface Reading { index: number; label: string; y: number; near: number | null }
interface Finger { id: number; x: number; y: number; reads: boolean; hold: ReturnType<typeof setTimeout> }

/** A finger that moves less than this is still tapping. */
const TAP = 8
/** A finger that rests this long reads at once. */
const HOLD = 250
/** A tap within this distance of a line means that line. */
const NEAR = 24

const touched = new WeakSet<Chart>()
const readings = new Map<Chart, Reading>()
const bars = new WeakMap<Chart, HTMLElement>()

/** The chart shows a moment that a finger chose. */
export const readsByTouch = (chart: Chart): boolean => readings.has(chart)

function send(chart: Chart, type: 'mousemove' | 'mouseout', x = 0, y = 0) {
  const box = chart.canvas.getBoundingClientRect()
  const event = new MouseEvent(type, { clientX: box.left + x, clientY: box.top + y })
  // Engines disagree about the offsets of an event a page makes; without them Chart.js measures from the window.
  Object.defineProperties(event, { offsetX: { value: 0 }, offsetY: { value: 0 } })
  chart.canvas.dispatchEvent(event)
}

const count = (chart: Chart) => chart.data.labels?.length ?? 0

function indexAt(chart: Chart, clientX: number): number | null {
  const index = Math.round(Number(chart.scales.x?.getValueForPixel(clientX - chart.canvas.getBoundingClientRect().left)))
  return Number.isFinite(index) && count(chart) ? Math.min(count(chart) - 1, Math.max(0, index)) : null
}

function points(chart: Chart, index: number) {
  return chart.data.datasets.flatMap((dataset, datasetIndex) => {
    const point = chart.isDatasetVisible(datasetIndex) && dataset.data[index] != null ? chart.getDatasetMeta(datasetIndex).data[index] : undefined
    // One pixel down from its top, a bar is under the pointer too.
    return point ? [{ datasetIndex, y: Number(point.tooltipPosition(true).y) + 1 }] : []
  })
}

function lineAt(chart: Chart, index: number, y: number): number | null {
  const [first] = points(chart, index).map((point) => ({ ...point, far: Math.abs(point.y - y) })).sort((a, b) => a.far - b.far)
  return first && first.far <= NEAR ? first.datasetIndex : null
}

/** `near` is the line a tap meant; left out, the line chosen before stays. */
function mark(chart: Chart, index: number, y: number, near?: number | null) {
  for (const other of readings.keys()) if (other !== chart) endReading(other)
  const { left, right, top, bottom } = chart.chartArea
  const reading = { index, label: String(chart.data.labels?.[index]), y, near: near === undefined ? readings.get(chart)?.near ?? null : near }
  readings.set(chart, reading)
  chartFollower(chart)?.(index, reading.near)
  // Bars answer only to a pointer on them.
  const height = chart.options.interaction?.intersect ? points(chart, index)[0]?.y ?? y : y
  const x = Number(chart.scales.x.getPixelForValue(index))
  send(chart, 'mousemove', Math.min(right, Math.max(left, x)), Math.min(bottom - 1, Math.max(top + 1, height)))
}

export function endReading(chart: Chart) {
  if (!readings.delete(chart)) return
  bars.get(chart)?.remove()
  bars.delete(chart)
  chartFollower(chart)?.(null, null)
  if (chart.canvas) send(chart, 'mouseout')
}

function step(chart: Chart, by: -1 | 1) {
  const reading = readings.get(chart)
  if (reading) mark(chart, Math.min(count(chart) - 1, Math.max(0, reading.index + by)), reading.y)
}

function stepButton(chart: Chart, by: -1 | 1): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', i18n.global.t(by < 0 ? 'common.chartEarlier' : 'common.chartLater'))
  button.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${iconPaths[by < 0 ? 'chevronLeft' : 'chevronRight']}" /></svg>`
  button.addEventListener('click', () => step(chart, by))
  return button
}

/** The time over the axis labels. A chart whose inspector says more than its key (`agBeside`) says it under the time. */
function draw(chart: Chart) {
  const reading = readings.get(chart)
  const room = chart.canvas?.parentElement
  if (!reading || !room) return
  let bar = bars.get(chart)
  if (!bar) {
    bar = document.createElement('div')
    bar.className = 'ag-chart-moment'
    bar.dataset.testid = 'chart-moment'
    const words = document.createElement('div')
    words.setAttribute('aria-live', 'polite')
    bar.append(stepButton(chart, -1), words, stepButton(chart, 1))
    if (getComputedStyle(room).position === 'static') room.style.position = 'relative'
    room.append(bar)
    bars.set(chart, bar)
  }
  const { tooltip } = chart
  const beside = (chart.options.plugins?.tooltip as { agBeside?: boolean } | undefined)?.agBeside && tooltip
    ? [...tooltip.body.flatMap((part) => part.lines), ...tooltip.footer].map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ') : ''
  const words = bar.children[1]!
  const time = document.createElement('strong')
  time.textContent = tooltip?.title?.join(' · ') || reading.label
  words.replaceChildren(time)
  if (beside) { const more = document.createElement('span'); more.textContent = beside; words.append(more) }
  const [earlier, later] = [bar.firstElementChild, bar.lastElementChild] as HTMLButtonElement[]
  earlier.disabled = reading.index === 0
  later.disabled = reading.index === count(chart) - 1
  bar.style.setProperty('--ag-axis', `${Math.ceil(chart.height - chart.chartArea.bottom)}px`)
}

const fingers = new WeakMap<Chart, Finger>()
const cleanups = new WeakMap<Chart, () => void>()

function lift(chart: Chart) {
  const finger = fingers.get(chart)
  if (finger) clearTimeout(finger.hold)
  fingers.delete(chart)
}

function listen(chart: Chart) {
  const { canvas } = chart
  const read = (clientX: number, clientY: number, near?: number | null) => {
    const index = indexAt(chart, clientX)
    if (index !== null) mark(chart, index, clientY - canvas.getBoundingClientRect().top, near)
  }
  /** The hand has taken the mouse again. */
  const isMouse = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return false
    if (touched.delete(chart)) endReading(chart)
    return true
  }
  const down = (event: PointerEvent) => {
    if (isMouse(event)) return
    if (!event.isPrimary || !chart.scales.x) return
    touched.add(chart)
    lift(chart)
    const finger: Finger = { id: event.pointerId, x: event.clientX, y: event.clientY, reads: false, hold: setTimeout(() => { finger.reads = true; read(finger.x, finger.y) }, HOLD) }
    fingers.set(chart, finger)
  }
  const move = (event: PointerEvent) => {
    if (isMouse(event)) return
    const finger = fingers.get(chart)
    if (!finger || event.pointerId !== finger.id) return
    const across = Math.abs(event.clientX - finger.x), along = Math.abs(event.clientY - finger.y)
    if (!finger.reads && across < TAP && along < TAP) return
    clearTimeout(finger.hold)
    if (!finger.reads && along >= across) { lift(chart); return }
    finger.reads = true
    finger.x = event.clientX
    read(event.clientX, event.clientY)
  }
  const up = (event: PointerEvent) => {
    const finger = fingers.get(chart)
    if (!finger || event.pointerId !== finger.id) return
    lift(chart)
    if (finger.reads) return
    const index = indexAt(chart, event.clientX)
    if (index === null) return
    const near = lineAt(chart, index, event.clientY - canvas.getBoundingClientRect().top)
    const before = readings.get(chart)
    if (before?.index === index && (near === null || near === before.near)) endReading(chart)
    else read(event.clientX, event.clientY, near)
  }
  const cancel = () => lift(chart)
  // After a touch the browser plays a mouse as well. Chart.js keeps only the last movement of a frame, so the played one
  // would take the place of the mark.
  const played = (event: Event) => { if (event.isTrusted && touched.has(chart)) event.stopImmediatePropagation() }
  // A finger that rests on a drawing asks for no menu.
  const menu = (event: Event) => { if (touched.has(chart)) event.preventDefault() }
  // A tap outside the chart's room is over with it; a scroll ends in pointercancel and keeps the mark.
  const outside = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || !readings.has(chart) || !(event.target instanceof Node)) return
    const room = canvas.closest('.ag-plot-room, .account-trends, .card, .ag-frame, .modal-body, section') ?? canvas.parentElement
    if (!room?.contains(event.target)) endReading(chart)
  }
  canvas.style.touchAction = 'pan-y'
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener('contextmenu', menu)
  canvas.addEventListener('mousemove', played, true)
  canvas.addEventListener('mouseout', played, true)
  document.addEventListener('pointerup', outside, true)
  cleanups.set(chart, () => {
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointercancel', cancel)
    canvas.removeEventListener('contextmenu', menu)
    canvas.removeEventListener('mousemove', played, true)
    canvas.removeEventListener('mouseout', played, true)
    document.removeEventListener('pointerup', outside, true)
  })
}

export const chartTouch: Plugin = {
  id: 'ag-chart-touch',
  afterInit: listen,
  // In a finger's hands the chart hears only what is sent above, not its own touch and click events.
  beforeEvent(chart, { event }: { event: ChartEvent }) {
    const native = event.native
    if (native && native.isTrusted && (touched.has(chart) || native.type.startsWith('touch'))) return false
  },
  afterEvent(chart) { draw(chart) },
  // New figures or a new width: the mark stays with its time, or goes with it.
  afterUpdate(chart) {
    const reading = readings.get(chart)
    if (!reading) return
    const index = (chart.data.labels ?? []).findIndex((label) => String(label) === reading.label)
    requestAnimationFrame(() => {
      if (!chart.canvas || readings.get(chart) !== reading) return
      if (index < 0) endReading(chart)
      else mark(chart, index, reading.y)
    })
  },
  beforeDestroy(chart) {
    lift(chart)
    readings.delete(chart)
    bars.get(chart)?.remove()
    bars.delete(chart)
    cleanups.get(chart)?.()
    cleanups.delete(chart)
  },
}
