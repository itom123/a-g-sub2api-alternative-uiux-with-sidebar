<template>
  <!-- A patch bay: at the left what was asked for, at the right what the answers look like. A straight wire is a match, a
       slanted one is not. Under it, always in the same place, what the chosen wire says, and its fingerprint. -->
  <div ref="root" class="check-board" :data-set="phase" @pointerover="over" @pointerleave="leave" @focusin="arrive" @focusout="depart" @click="press" @keydown="walk">
    <div class="check-title"><small>{{ typeof left === 'string' ? left : near ? left(near.group) : '' }}</small><h3>{{ copy.fingerprint }}</h3><small>{{ fill(copy.numbers, { n: near?.cell.numbers ?? 0 }) }}</small></div>
    <div class="check-bay" :style="{ '--rows': ends.length }">
      <small>{{ copy.asked }}</small><small>{{ copy.wires }}</small><small>{{ copy.found }}</small>
      <div class="check-side" data-side="in" role="group" :aria-label="copy.asked">
        <button v-for="(name, row) in models" :key="name" type="button" :data-row="row" :aria-pressed="name === model" :data-lit="isRow(row) || undefined" :data-off="dimmed(line => line.cell.model === name) || undefined" :aria-label="name"><CheckName :name="name" /><i class="check-jack" :data-tall="groups > 1 || undefined" aria-hidden="true" /></button>
        <em v-for="(end, place) in ends.slice(models.length)" :key="end.name">{{ place ? '' : copy.others }}</em>
      </div>
      <div ref="room" class="check-wires" aria-hidden="true">
        <svg class="ins-plot" :viewBox="`0 0 ${width} ${ends.length * ROW}`" :style="{ height: `${ends.length * ROW}px` }">
          <path v-for="wire in wires" :key="wire.key" class="check-wire" :d="wire.d" :data-look="wire.cell.look" :data-mine="lit.keys.has(wire.key) || undefined" :data-on="wire.key === lit.one?.key || undefined" :data-off="!lit.keys.has(wire.key) || undefined" />
          <path v-for="wire in wires" :key="`hit-${wire.key}`" class="check-hit" :d="wire.d" :data-line="wire.key" />
        </svg>
      </div>
      <div class="check-side" data-side="out" role="group" :aria-label="copy.found">
        <button v-for="(end, place) in ends" :key="end.name" type="button" :data-end="place" :aria-pressed="Boolean(chosen) && endOf(ends, chosen!.cell) === place" :data-lit="isEnd(place) || undefined" :data-off="dimmed(line => endOf(ends, line.cell) === place, place) || undefined" :aria-label="end.name"><CheckName :name="end.name" /><i class="check-jack" :data-tall="groups > 1 || undefined" aria-hidden="true" /></button>
      </div>
    </div>
    <div class="check-read check-part" aria-live="polite" data-testid="model-check-reading">
      <span><b>{{ said.who }}</b><small class="check-one">{{ said.what }}</small></span>
      <span :data-look="said.look"><i v-if="said.look" class="ins-lamp" :data-state="said.look" aria-hidden="true" />{{ said.result }}</span>
      <span><small>{{ said.sure }}</small><small>{{ said.use }}</small></span>
    </div>
    <CheckTwins class="check-part" :cell="near?.cell ?? null" :contrast="contrast" :ends="ends" :phase="phase" />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useReveal, useWidth } from '@/features/model-instruments/reveal'
import { endOf, endsOf, lineKey, type Line, type Peek } from './board'
import CheckName from './CheckName.vue'
import CheckTwins from './CheckTwins.vue'
import { fill, useCopy } from './messages'
import { percent } from './shape'

const props = withDefaults(defineProps<{
  lines: Line[]
  /** The models that are asked for, one in each row. */
  models: string[]
  groups?: number
  also?: string[]
  /** When the answers came: for all of them, or for each account. */
  left?: string | ((group: number) => string)
  /** What to say about a whole account. */
  about?: (group: number) => { who: string; what: string; result: string; use: string }
}>(), { groups: 1, also: () => [], left: '', about: undefined })
const group = defineModel<number>('group', { default: 0 })
const model = defineModel<string>('model', { required: true })
const peek = defineModel<Peek>('peek', { default: null })
/** The height of a row, and how far the wires of two accounts stand apart at most. */
const ROW = 48, APART = 6
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const room = ref<HTMLElement | null>(null)
const phase = useReveal(root, 700)
const width = useWidth(room, 480)

const ends = computed(() => endsOf(props.models, props.lines, props.also))
const chosen = computed(() => props.lines.find(line => line.key === lineKey(group.value, model.value)))
const wires = computed(() => {
  const apart = Math.min(APART, 30 / Math.max(1, props.groups - 1))
  return props.lines.map(line => {
    const shift = (line.group - (props.groups - 1) / 2) * apart, middle = (row: number) => row * ROW + ROW / 2 + shift
    const from = middle(props.models.indexOf(line.cell.model)), end = endOf(ends.value, line.cell), half = width.value / 2
    return { ...line, d: end < 0 ? `M0 ${from}H${Math.min(28, width.value * 0.3)}` : `M0 ${from}C${half} ${from} ${half} ${middle(end)} ${width.value} ${middle(end)}` }
  // What needs attention lies on top.
  }).sort((a, b) => Number(a.cell.look === 'issue') - Number(b.cell.look === 'issue'))
})

/* ----- What is under the mouse or has the keyboard lights up; without one, the choice does. */
const isRow = (row: number) => Boolean(peek.value && 'row' in peek.value && peek.value.row === row)
const isEnd = (end: number) => Boolean(peek.value && 'end' in peek.value && peek.value.end === end)
const lit = computed(() => {
  const at = peek.value, of = (test: (line: Line) => boolean) => new Set(props.lines.filter(test).map(line => line.key))
  if (!at) return { keys: of(line => line.group === group.value), one: chosen.value }
  if ('line' in at) return { keys: new Set([at.line]), one: props.lines.find(line => line.key === at.line) }
  if ('group' in at) return { keys: of(line => line.group === at.group), one: undefined }
  if ('end' in at) return { keys: of(line => endOf(ends.value, line.cell) === at.end), one: undefined }
  const name = props.models[at.row]!
  return { keys: of(line => line.cell.model === name), one: props.lines.find(line => line.key === lineKey(group.value, name)) }
})
/** A name without a lit wire steps back, unless it is the one that is looked at. */
function dimmed(test: (line: Line) => boolean, end = -1) {
  return Boolean(peek.value) && !isEnd(end) && !props.lines.some(line => lit.value.keys.has(line.key) && test(line))
}
/** The curves follow the light: the result under the mouse, or the same model at the account under it. */
const near = computed(() => lit.value.one ?? (peek.value && 'group' in peek.value ? props.lines.find(line => line.key === lineKey((peek.value as { group: number }).group, model.value)) : undefined) ?? chosen.value)
/** A match stands beside another model of the same test, to show how different two fingerprints are. */
const contrast = computed(() => {
  const cell = near.value?.cell
  if (!cell || cell.other) return cell?.other ?? null
  const other = props.lines.find(line => line.cell.expected && line.cell.entry && line.cell.entry !== cell.entry)?.cell
  return other ? { name: other.entry!, counts: other.expected! } : null
})
const nameOf = (entry?: string) => ends.value.find(end => end.entry === entry)?.name ?? entry ?? ''
const said = computed(() => {
  const at = peek.value
  if (at && 'group' in at && props.about) return { look: undefined, sure: '', ...props.about(at.group) }
  if (at && 'end' in at) {
    const all = props.lines.filter(line => lit.value.keys.has(line.key)), names = [...new Set(all.map(line => line.who ?? line.cell.model))].join(' · ')
    return { look: undefined, who: ends.value[at.end]?.name ?? '', what: names, result: all.length ? fill(all.length === 1 ? copy.value.endOne : copy.value.endMany, { n: all.length }) : copy.value.endNone, sure: '', use: all.length ? copy.value.press : '' }
  }
  const line = lit.value.one
  if (!line) return { look: undefined, who: '', what: '', result: copy.value.untested, sure: '', use: '' }
  const { cell, who } = line
  return {
    look: cell.look, who: who ?? cell.model, what: who ? fill(copy.value.askedFor, { name: cell.model }) : copy.value.asked,
    result: cell.look === 'ok' ? copy.value.results.match : cell.look === 'issue' ? fill(copy.value.like, { name: nameOf(cell.near) }) : cell.result && cell.result !== 'unconfirmed' ? copy.value.results[cell.result] : copy.value.unclear,
    sure: cell.sure == null ? cell.numbers ? cell.result === 'not_in_library' ? '' : copy.value.low : copy.value.nothing : fill(copy.value.sure, { share: percent(cell.sure) }),
    use: cell.requests == null ? cell.look === 'issue' && cell.result ? copy.value.results[cell.result] : '' : fill(copy.value.requests, { n: cell.requests.toLocaleString() }),
  }
})

/* ----- A mouse lights what it touches. A finger or a key chooses. */
function found(target: EventTarget | null): Peek {
  const at = (target as Element | null)?.closest?.<HTMLElement | SVGElement>('[data-row], [data-end], [data-line]')?.dataset
  return !at ? null : at.line ? { line: at.line } : at.row ? { row: Number(at.row) } : { end: Number(at.end) }
}
let byKey = false
function over(event: PointerEvent) { if (event.pointerType === 'mouse') peek.value = found(event.target) }
function leave() { peek.value = null }
function arrive(event: FocusEvent) { if (byKey || (event.target as Element).matches?.(':focus-visible')) peek.value = found(event.target) }
function depart() { peek.value = null }
function press(event: MouseEvent) {
  const at = found(event.target)
  if (!at) return
  // A finger leaves no light behind: what it chose is chosen.
  const finger = (event as PointerEvent).pointerType === 'touch'
  if ('row' in at) model.value = props.models[at.row]!
  else if ('line' in at) choose(props.lines.find(line => line.key === at.line)!)
  else if ('end' in at) {
    // Each press shows the next result that looks like this name.
    const all = props.lines.filter(line => endOf(ends.value, line.cell) === at.end), here = all.findIndex(line => line.key === chosen.value?.key)
    if (all.length) choose(all[(here + 1) % all.length]!)
    if (finger || !all.length) { peek.value = all.length ? null : at; return }
    peek.value = null
    return
  }
  if (finger) peek.value = null
}
function choose(line: Line) { group.value = line.group; model.value = line.cell.model }
/** The arrows walk through one side. */
function walk(event: KeyboardEvent) {
  const way = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[event.key], side = (event.target as Element).closest?.('.check-side')
  if (!way || !side || event.ctrlKey || event.metaKey || event.altKey) return
  event.preventDefault()
  const all = [...side.querySelectorAll('button')], here = all.indexOf(event.target as HTMLButtonElement)
  byKey = true
  all[(here + way + all.length) % all.length]?.focus()
  byKey = false
}
</script>
