import type { Chart } from 'chart.js'

type SelectPoint = (index: number | null) => void
const keyListeners = new WeakMap<Chart, SelectPoint>()

/** Reuse the HTML key's normal value formatter when moving by keyboard. */
export function followChartInspection(chart: Chart, listener?: SelectPoint) {
  if (listener) keyListeners.set(chart, listener)
  else keyListeners.delete(chart)
}

/** A paired chart has its own shared keyboard target. Never insert a second stop there. */
export function bindChartInspection(chart: Chart, hint: string, onSelect: SelectPoint) {
  const canvas = chart.canvas
  if (canvas.closest('.account-trends[tabindex]') || canvas.hasAttribute('tabindex')) return

  let selected: number | null = null
  canvas.tabIndex = 0
  canvas.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End Escape')
  canvas.setAttribute('aria-description', hint)

  function select(index: number | null) {
    const active: { datasetIndex: number; index: number }[] = []
    if (index !== null && chart.getDataVisibility(index)) {
      chart.data.datasets.forEach((dataset, datasetIndex) => {
        if (chart.isDatasetVisible(datasetIndex) && dataset.data[index] != null) {
          active.push({ datasetIndex, index })
        }
      })
    }
    selected = index
    chart.setActiveElements(active)
    const first = active[0]
    const element = first && chart.getDatasetMeta(first.datasetIndex).data[first.index]
    const position = element?.tooltipPosition(true) ?? { x: 0, y: 0 }
    chart.tooltip?.setActiveElements(active, position)
    keyListeners.get(chart)?.(index)
    onSelect(index)
    chart.draw()
  }

  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    const last = (chart.data.labels?.length ?? 0) - 1
    if (last < 0) return
    let index: number | null
    switch (event.key) {
      case 'Home': index = 0; break
      case 'End': index = last; break
      case 'ArrowLeft': index = selected === null ? last : Math.max(0, selected - 1); break
      case 'ArrowRight': index = selected === null ? 0 : Math.min(last, selected + 1); break
      case 'Escape':
        if (selected === null && !chart.getActiveElements().length) return
        index = null
        break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
    select(index)
  }
  function blur() {
    if (selected !== null) select(null)
  }
  canvas.addEventListener('keydown', keydown)
  canvas.addEventListener('blur', blur)
  return () => {
    canvas.removeEventListener('keydown', keydown)
    canvas.removeEventListener('blur', blur)
    canvas.removeAttribute('tabindex')
    canvas.removeAttribute('aria-keyshortcuts')
    canvas.removeAttribute('aria-description')
  }
}
