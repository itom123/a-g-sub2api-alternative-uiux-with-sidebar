import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'

/** Angles in degrees, clockwise from the top; radii in the units of the drawing. */
const round = (value: number) => Math.round(value * 100) / 100
export function polar(r: number, at: number): [number, number] {
  const turn = at * Math.PI / 180
  return [round(Math.sin(turn) * r), round(-Math.cos(turn) * r)]
}
const point = (r: number, at: number) => polar(r, at).join(' ')
export const ray = (from: number, to: number, at: number) => `M${point(from, at)}L${point(to, at)}`
export const arc = (r: number, from: number, to: number) => to - from >= 360
  ? `M${point(r, 0)}A${r} ${r} 0 1 1 ${point(r, 180)}A${r} ${r} 0 1 1 ${point(r, 0)}`
  : `M${point(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(r, to)}`
/** The same arc read from right to left, for words in the lower half. */
export const arcBack = (r: number, from: number, to: number) => `M${point(r, to)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${point(r, from)}`
export function sector(inner: number, outer: number, from: number, to: number): string {
  if (outer - inner < 0.05 || to - from < 0.01) return ''
  const large = to - from > 180 ? 1 : 0
  return `M${point(inner, from)}L${point(outer, from)}A${round(outer)} ${round(outer)} 0 ${large} 1 ${point(outer, to)}L${point(inner, to)}A${round(inner)} ${round(inner)} 0 ${large} 0 ${point(inner, from)}Z`
}

export interface Spoke<T> { item: T; angle: number; unit: number; width: number }
export interface Section<T> { platform: string; label: string; items: T[] }
export interface Bow { platform: string; label: string; count: number; from: number; to: number }
/**
 * All models once round the dial, a gap between two providers and a wider one on top, where the scale is written. With few
 * models a spoke stays a spoke: no wider than `widest`.
 */
export function around<T>(sections: Array<Section<T>>, { gap = 0.7, top = 1.15, share = 0.72, widest = 15 } = {}): { spokes: Array<Spoke<T>>; bows: Bow[] } {
  const count = sections.reduce((sum, section) => sum + section.items.length, 0)
  if (!count) return { spokes: [], bows: [] }
  const head = Math.max(17, 360 * top / (count + gap * (sections.length - 1) + top))
  const unit = (360 - head) / (count + gap * (sections.length - 1))
  const spokes: Array<Spoke<T>> = [], bows: Bow[] = []
  let at = head / 2
  for (const section of sections) {
    const from = at
    for (const item of section.items) { spokes.push({ item, angle: at + unit / 2, unit, width: Math.min(widest, unit * share) }); at += unit }
    bows.push({ platform: section.platform, label: section.label, count: section.items.length, from, to: at })
    at += unit * gap
  }
  return { spokes, bows }
}
/** The spoke at an angle; none in the gaps. */
export const spokeAt = <T>(spokes: Array<Spoke<T>>, angle: number) => spokes.find(spoke => Math.abs(spoke.angle - angle) <= spoke.unit / 2)

/** The same direction written so that a hand takes the short way round. */
export const shortWay = (from: number, to: number) => from + (((to - from) % 360) + 540) % 360 - 180

const still = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof requestAnimationFrame === 'undefined'
const ease = (t: number) => 1 - (1 - t) ** 3
/**
 * Figures that glide to their new values, for shapes that no style can move. What is new grows out of `birth`; the first
 * time, one after the other. It runs only while something changes, and not at all where motion is unwanted.
 */
export function useGlide(target: () => Map<string, number[]>, birth: (value: number[]) => number[], shown: Ref<'no' | 'first' | 'yes'>, ms = 400, step = 18) {
  const now = shallowRef(new Map<string, number[]>())
  const moving = ref(false)
  let frame = 0
  function run() {
    cancelAnimationFrame(frame)
    const goal = target()
    if (still()) { now.value = goal; moving.value = false; return }
    if (shown.value === 'no') { now.value = new Map([...goal].map(([key, value]) => [key, birth(value)])); return }
    // Only the hand moved: nothing to draw again.
    if (now.value.size === goal.size && [...goal].every(([key, value]) => now.value.get(key)?.every((entry, place) => Math.abs(entry - value[place]!) < 1e-6))) { now.value = goal; moving.value = false; return }
    const from = new Map([...goal].map(([key, value]) => [key, now.value.get(key) ?? birth(value)]))
    const lag = shown.value === 'first' ? step : 0
    const start = performance.now(), whole = ms + lag * goal.size
    moving.value = true
    const tick = (time: number) => {
      const past = time - start
      let index = 0
      now.value = past >= whole ? goal : new Map([...goal].map(([key, value]) => {
        const share = ease(Math.min(1, Math.max(0, (past - lag * index++) / ms))), first = from.get(key)!
        return [key, value.map((entry, place) => first[place]! + (entry - first[place]!) * share)]
      }))
      if (past < whole) frame = requestAnimationFrame(tick)
      else moving.value = false
    }
    frame = requestAnimationFrame(tick)
  }
  watch([target, () => shown.value !== 'no'], run, { immediate: true })
  onBeforeUnmount(() => cancelAnimationFrame(frame))
  return { now, moving }
}
