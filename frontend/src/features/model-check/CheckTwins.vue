<template>
  <!-- Two mirrors on one scale of numbers. Above the axis stand the answers, below it a fingerprint of the library: of the
       model that was asked for, and of another one. Where the two halves do not agree the gap is filled. -->
  <div class="check-fingers">
    <div ref="root" class="check-twins" role="slider" tabindex="0" :aria-label="copy.numberLabel" aria-valuemin="1" :aria-valuemax="NUMBERS" :aria-valuenow="number ?? 1" :aria-valuetext="spoken" :aria-disabled="!goal || undefined" @pointermove="follow" @pointerdown="follow" @pointerleave="$event.pointerType === 'mouse' && (own = null)" @keydown="step">
      <figure v-for="(side, place) in sides" :key="place">
        <figcaption><b>{{ side.name }}</b><small>{{ side.word }}</small></figcaption>
        <svg class="ins-plot" aria-hidden="true" :ref="element => { if (!place) plate = element as SVGSVGElement }" :viewBox="`0 0 ${width} ${high}`" :style="{ height: `${high}px` }">
          <template v-if="goal">
            <path class="check-came" :d="side.came" /><path class="check-library" :d="side.library" /><path class="check-gap" :d="side.gap" /><path class="check-edge" :d="side.edge" />
            <path class="check-axis" :d="`M0 ${mid}H${width}`" /><path class="check-hand" :d="`M${hand} ${FLAG}V${2 * mid}`" />
            <rect class="check-flag" :x="flag - 20" y="0" width="40" :height="FLAG" /><text class="check-flag-word" :x="flag" y="14" text-anchor="middle">{{ number }}</text>
            <text v-for="mark in marks" :key="mark.n" :x="mark.x" :y="high - 4" :text-anchor="mark.anchor">{{ mark.n }}</text>
          </template>
          <path v-else class="check-edge" stroke-dasharray="2 4" :d="`M0 ${mid}H${width}`" />
        </svg>
      </figure>
    </div>
    <div class="check-figures check-part">
      <div v-for="figure in figures" :key="figure.key"><small><i :data-key="figure.key" aria-hidden="true" />{{ figure.name }}</small><b>{{ figure.value }}</b></div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useGlide } from '@/features/model-instruments/dial'
import { useWidth } from '@/features/model-instruments/reveal'
import type { Cell, End } from './board'
import { fill, useCopy } from './messages'
import { NARROW, NUMBERS, shape, signed } from './shape'

const props = defineProps<{ cell: Cell | null; contrast: { name: string; counts: number[] } | null; ends: End[]; phase: 'no' | 'first' | 'yes' }>()
/** The flag at the number that is read, and the line of the scale, are both this high. One unit is one pixel. */
const FLAG = 20
/** A small difference stays small: the scale never goes under 15 per cent. */
const LEAST = 0.15
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const plate = ref<SVGSVGElement | null>(null)
const whole = useWidth(root, 1112)
const wide = computed(() => whole.value > NARROW)
const width = computed(() => Math.max(200, wide.value ? whole.value / 2 - 48 : whole.value - 32))
const high = computed(() => wide.value ? 216 : 168)
const mid = computed(() => (high.value - FLAG) / 2)

const flat = Array.from({ length: NUMBERS }, () => 0)
const goal = computed(() => props.cell?.now && props.cell.numbers ? { now: shape(props.cell.now), asked: props.cell.expected ? shape(props.cell.expected) : flat, other: props.contrast ? shape(props.contrast.counts) : flat } : null)
const top = computed(() => Math.max(LEAST, ...Object.values(goal.value ?? {}).flat().map(Math.abs)))
const { now: glide } = useGlide(() => new Map(Object.entries(goal.value ?? { now: flat, asked: flat, other: flat }).map(([key, list]) => [key, list.map(value => value / top.value)])), value => value.map(() => 0), toRef(props, 'phase'), 240, 0)

/* ----- The number that is read: under the pointer, or the one where answers and library differ most */
const own = ref<number | null>(null)
const number = computed(() => {
  if (!goal.value) return null
  if (own.value) return own.value
  const { now, asked } = goal.value, gaps = now.map((value, at) => at > 4 && at < NUMBERS - 5 ? Math.abs(value - asked[at]!) : 0)
  return gaps.indexOf(Math.max(...gaps)) + 1
})
const x = (at: number) => (at + 0.5) / NUMBERS * width.value
const hand = computed(() => x((number.value ?? 1) - 1))
const flag = computed(() => Math.min(width.value - 20, Math.max(20, hand.value)))
const marks = computed(() => [1, 100, 200, 300].map(n => ({ n, x: n === 1 ? 0 : x(n - 1), anchor: n === 1 ? 'start' as const : 'middle' as const })))
const nameOf = (entry?: string) => props.ends.find(end => end.entry === entry)?.name ?? entry ?? '–'
const sides = computed(() => {
  const of = (key: string) => glide.value.get(key) ?? flat, look = props.cell?.look
  const axis = mid.value, base = axis * 0.42, reach = axis * 0.44
  const edge = (list: number[], way: 1 | -1) => list.map((value, at) => `${x(at).toFixed(1)} ${(axis + way * (base + value * reach)).toFixed(1)}`)
  const area = (list: number[], way: 1 | -1) => `M0 ${axis}L${edge(list, way).join('L')}L${width.value} ${axis}Z`
  return [{ key: 'asked', name: props.cell?.model ?? '', head: copy.value.twinAsked, same: look === 'ok' }, { key: 'other', name: props.contrast ? nameOf(props.contrast.name) : '–', head: look === 'issue' ? copy.value.twinFound : copy.value.twinOther, same: look === 'issue' }].map(({ key, name, head, same }) => ({
    name, word: goal.value ? look === 'none' ? head : `${head}\u00a0· ${same ? copy.value.same : copy.value.notSame}` : copy.value.nothing,
    came: area(of('now'), -1), library: area(of(key), 1), edge: `M${edge(of(key), 1).join('L')}`, gap: `M${edge(of('now'), 1).join('L')}L${edge(of(key), 1).reverse().join('L')}Z`,
  }))
})
const read = (key: 'now' | 'asked' | 'other') => goal.value ? signed(goal.value[key][number.value! - 1]!) : '–'
const figures = computed(() => [
  { key: 'now', name: copy.value.keyNow, value: read('now') }, { key: 'library', name: props.cell?.model ?? '–', value: read('asked') },
  { key: 'other', name: props.contrast ? nameOf(props.contrast.name) : '–', value: props.contrast ? read('other') : '–' },
  { key: 'gap', name: copy.value.gap, value: goal.value ? fill(copy.value.points, { n: Math.abs(Math.round(goal.value.now[number.value! - 1]! * 100) - Math.round(goal.value.asked[number.value! - 1]! * 100)) }) : '–' },
])
const spoken = computed(() => goal.value ? `${fill(copy.value.number, { n: number.value! })}: ${figures.value.map(figure => `${figure.name} ${figure.value}`).join(', ')}` : copy.value.nothing)

function follow(event: PointerEvent) {
  const box = (event.target as Element).closest('figure')?.querySelector('svg')?.getBoundingClientRect()
  if (!box?.width || !goal.value) return
  own.value = Math.min(NUMBERS, Math.max(1, Math.floor((event.clientX - box.left) / box.width * NUMBERS) + 1))
}
/** What a finger marked stays until it presses elsewhere (owner, 25 December 2026). */
useEventListener(document, 'pointerdown', event => { if (!root.value?.contains(event.target as Node)) own.value = null }, true)
function step(event: KeyboardEvent) {
  if (!goal.value || event.ctrlKey || event.metaKey || event.altKey) return
  const far = event.shiftKey ? 10 : 1, now = number.value!
  const next = ({ ArrowRight: now + far, ArrowUp: now + far, ArrowLeft: now - far, ArrowDown: now - far, Home: 1, End: NUMBERS } as Record<string, number>)[event.key]
  if (next == null) return
  event.preventDefault()
  own.value = Math.min(NUMBERS, Math.max(1, next))
}
</script>
