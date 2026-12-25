import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'
import { fill, useCopy } from './messages'
import type { ModelStatus, StripCell } from './status'

export const seconds = (ms: number | null | undefined) => ms == null ? '—' : `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s`

/** When a part of the range was: hours alone within a day, with the date over more days, the date alone where `short`. */
export function usePartName() {
  const { locale } = useI18n()
  return (cell: Pick<StripCell, 'start' | 'end'>, span: number, short = false) => {
    const long = span > 26 * 3_600_000
    const whole = cell.end - cell.start >= 86_400_000 || (short && long)
    const format = new Intl.DateTimeFormat(locale.value, long ? { month: '2-digit', day: '2-digit', ...(whole ? {} : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    return whole ? format.format(cell.start) : `${format.format(cell.start)}–${new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(cell.end)}`
  }
}
export function useCellLines() {
  const copy = useCopy()
  const partName = usePartName()
  return (cell: StripCell | undefined, span: number, title?: string) => cell ? [
    ...(title ? [title] : []), partName(cell, span),
    cell.state === 'none' ? copy.value.none : cell.state === 'ok' ? copy.value.available : copy.value.issues,
    ...(cell.state !== 'none' && cell.success != null ? [`${copy.value.successRate} ${(cell.success * 100).toFixed(cell.success === 1 ? 0 : 1)}%`] : []),
    ...(cell.first != null ? [`${copy.value.firstToken} ${seconds(cell.first)}`] : []),
  ] : []
}

export function useStripTip(status: MaybeRefOrGetter<ModelStatus | undefined>, name: () => string) {
  const copy = useCopy()
  const cellLines = useCellLines()
  const marked = ref(-1)
  const place = shallowRef<DOMRect | null>(null)
  const span = computed(() => { const cells = toValue(status)?.cells ?? []; return cells.length ? cells[cells.length - 1]!.end - cells[0]!.start : 0 })
  const tip = computed(() => cellLines(toValue(status)?.cells[marked.value], span.value))
  function point(index: number, at: DOMRect | null) { marked.value = index; place.value = at }
  const said = computed(() => {
    const cells = toValue(status)?.cells ?? []
    const count = (state: StripCell['state']) => cells.filter(cell => cell.state === state).length
    return fill(copy.value.strip, { model: name(), range: copy.value.last24h, ok: count('ok'), issue: count('issue'), none: count('none') })
  })
  return { marked, place, tip, point, said }
}
