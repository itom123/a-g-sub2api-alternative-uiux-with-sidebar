<template>
  <!-- One dial for one model at a time (owner's choice A, 31 December 2026). Round the baseline stand 355 marks, one for
       each number that the model was asked for: outwards it came more often than the mean, inwards less often. The grey
       shape behind them is the library's fingerprint of that model. The inner ring has one field for each question. -->
  <div ref="root" class="ins check" :data-set="phase" :data-wide="wide || undefined" data-testid="model-check-dial" :style="{ '--k': k }">
    <div class="ins-stage"><div class="ins-stage-room">
      <div class="ins-dial check-dial" @pointermove="follow" @pointerdown="follow" @pointerleave="$event.pointerType !== 'touch' && away()">
        <svg class="ins-plot" ref="plate" :viewBox="`${-view} ${-view} ${2 * view} ${2 * view}`">
          <g aria-hidden="true">
            <path v-if="drawn.library" class="check-library" fill-rule="evenodd" :d="drawn.library" />
            <circle class="check-base" :r="BASE" />
            <path class="check-now" :d="drawn.now" />
            <template v-if="drawn.other"><path class="check-other" data-ground :d="drawn.other" /><path class="check-other" :d="drawn.other" /></template>
            <g class="check-scale"><text v-for="mark in scale" :key="mark.n" :x="mark.x" :y="mark.y" :data-off="mark.near || undefined" text-anchor="middle" dominant-baseline="central">{{ mark.n }}</text></g>
            <g v-if="hand"><path class="check-hand" :d="hand.line" /><rect class="check-flag" :x="hand.x - FLAG[0] * k" :y="hand.y - FLAG[1] * k" :width="2 * FLAG[0] * k" :height="2 * FLAG[1] * k" /><text class="check-flag-word" :x="hand.x" :y="hand.y - 8 * k" text-anchor="middle" dominant-baseline="central">{{ hand.n }}</text><text class="check-flag-word" data-share :x="hand.x" :y="hand.y + 8 * k" text-anchor="middle" dominant-baseline="central">{{ hand.share }}</text></g>
            <g v-for="field in fields" :key="field.id" class="check-field" :data-state="field.state" @click="wide && emit('question', field.id)"><title>{{ field.title }}</title><path class="check-field-room" :d="field.room" /><path v-if="field.cross" class="check-field-cross" :d="field.cross" /></g>
          </g>
          <g class="check-hub" aria-hidden="true">
            <text class="check-hub-figure" :y="(wide ? 12 : 9) * k" text-anchor="middle">{{ model.confidence == null ? '–' : percent(model.confidence) }}</text>
            <text class="check-hub-small" :y="(wide ? 34 : 29) * k" text-anchor="middle">{{ copy.confidence }}</text>
          </g>
          <g v-if="wide" role="listbox" :aria-label="copy.dial" @keydown="step">
            <g v-for="(room, place) in rooms" :key="room.name" class="check-room" role="option" :data-name="room.name" :data-on="room.on || undefined" :aria-selected="room.on" :tabindex="room.on || missing && !place ? 0 : -1" :aria-label="room.said" @click="name = room.name"><title>{{ room.said }}</title>
              <path class="check-room-floor" :d="room.floor" /><path class="check-room-focus" :d="room.focus" />
              <path class="check-room-lamp" :data-state="room.lamp" :transform="room.lampAt" :d="LAMP[room.lamp]" />
              <path :id="`${uid}-${room.name}`" class="check-room-path" :d="room.path" /><text :style="{ fontSize: `${letters.size * k}px` }" dominant-baseline="central"><textPath :href="`#${uid}-${room.name}`" startOffset="50%" text-anchor="middle">{{ room.name }}</textPath></text>
            </g>
          </g>
        </svg>
      </div>
      <ul v-if="!wide" class="check-list" :aria-label="copy.dial"><li v-for="entry in week.models" :key="entry.name"><button type="button" :aria-pressed="entry.name === model.name" @click="name = entry.name"><i class="ins-lamp" :data-state="LAMPS[entry.result]" aria-hidden="true" /><b>{{ entry.name }}</b><span>{{ copy.results[entry.result] }}</span></button></li></ul>
      <section class="ins-corner check-corner" data-place="who" aria-live="polite">
        <h3>{{ model.name }}</h3>
        <p class="ins-state" :data-state="LAMPS[model.result]"><i class="ins-lamp" :data-state="LAMPS[model.result]" aria-hidden="true" />{{ missing ? copy.untested : copy.results[model.result] }}</p>
        <p class="check-line"><template v-for="(part, at) in likeness.split(' ')" :key="at">{{ at ? ' ' : '' }}<span class="check-whole">{{ part }}</span></template></p>
      </section>
      <section class="ins-corner check-corner" data-place="pay">
        <p class="check-score">{{ score(model) }}</p>
        <p class="check-line">{{ copy.test }}</p>
        <p class="check-line">{{ model.effort ? fill(copy.effort, { level: model.effort }) : '' }}</p>
        <p class="check-line">{{ left ? fill(copy.open, { n: left }) : '' }}</p>
      </section>
      <section class="ins-corner check-corner" data-place="sheet"><CheckWeeks :weeks="weeks" :model="model.name" :shown="week.id" /></section>
      <section class="ins-corner check-corner" data-place="groups">
        <Select v-if="dates.length > 1" class="check-date" :model-value="week.id" :options="dates" :searchable="false" :aria-label="copy.week" @update:model-value="emit('week', Number($event))" />
        <p v-else class="check-day">{{ day(week.date) }}</p>
        <p class="check-line">{{ model.numbers ? fill(copy.numbers, { n: model.numbers }) : '' }}</p>
        <button type="button" class="btn btn-secondary" :disabled="missing" :aria-expanded="open && !missing" @click="emit('open')">{{ copy.questions }}</button>
      </section>
    </div></div>
    <p class="ins-foot check-key"><span v-if="model.drawing"><i data-key="now" />{{ copy.keyNow }}</span><span v-if="drawn.library"><i data-key="library" />{{ copy.keyLibrary }}</span><span v-if="drawn.other"><i data-key="other" />{{ copy.keyOther }}</span><span v-if="renewed"><i data-key="renewed" />{{ copy.keyRenewed }}</span><span v-for="state in MARKS" :key="state"><i data-key="field" :data-state="state" />{{ { right: copy.keyRight, wrong: copy.keyWrong, none: copy.keyNone }[state] }}</span></p>
    <p class="ins-foot check-about">{{ copy.about }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { ModelCheckWeek, ModelCheckWeekModel } from '@/api/modelCheck'
import Select from '@/components/common/Select.vue'
import { arc, arcBack, polar, ray, sector, useGlide } from '@/features/model-instruments/dial'
import { useReveal, useWidth } from '@/features/model-instruments/reveal'
import CheckWeeks from './CheckWeeks.vue'
import { fill, useCopy, word } from './messages'
import { day, history, LAMPS, NUMBERS, percent, score, shape, signed, unfinished, VIEW, WIDE } from './shape'

const props = defineProps<{ week: ModelCheckWeek; weeks: ModelCheckWeek[]; open: boolean }>()
const emit = defineEmits<{ week: [id: number]; open: []; question: [id: string] }>()
/** The model that the dial shows. */
const name = defineModel<string>('name', { required: true })
const BASE = 208, REACH = 52, FIELD = [112, 134] as const, SCALE = 282, RING = [304, 344] as const
/** Half the width and the height of the flag at the hand, in pixels. */
const FLAG = [20, 18] as const
const MARKS = ['right', 'wrong', 'none'] as const
/** The lamps of `.ins-lamp`, drawn: the ring turns them, and a turned element of the page would be blurred. */
const LAMP = { ok: 'M-4 -8H4V8H-4Z', warn: 'M0 -4.5L5 4.5H-5Z', issue: 'M-4 -8H4V-2.6L-4 1ZM-4 3.8L4 0.3V8H-4Z', none: 'M-4 -1H4V1H-4Z' }
const copy = useCopy()
const uid = useId()
const root = ref<HTMLElement | null>(null)
const plate = ref<SVGSVGElement | null>(null)
const phase = useReveal(root, 1100)
const width = useWidth(root, typeof window === 'undefined' ? 1112 : window.innerWidth)
/** On a phone the names would be too small to read: the dial grows to the scale and the list under it has them. */
const wide = computed(() => width.value >= WIDE)
const view = computed(() => wide.value ? VIEW.wide : VIEW.phone)
/** Units of the drawing for one pixel, so that words keep their size at every width of the dial. */
const k = computed(() => Math.round(2 * view.value / Math.min(width.value >= 920 && width.value < 1060 ? 704 : 752, width.value) * 1000) / 1000)

/** Another week keeps the chosen model. A week that did not test it says so, and shows no other model in its place. */
const tested = computed(() => props.week.models.find(entry => entry.name === name.value))
const missing = computed(() => !tested.value)
const model = computed<ModelCheckWeekModel>(() => tested.value ?? { name: name.value, result: 'incomplete', rounds: 0, numbers: 0, effort: '', right: 0, answered: 0, marks: [] })
const renewed = computed(() => history(props.weeks, model.value.name, 12).some(bar => bar.newVersion))
const left = computed(() => unfinished(model.value))
const likeness = computed(() => {
  const { result, entry, closest, closest_by: share } = model.value
  if (missing.value) return ''
  if (result === 'incomplete') return copy.value.nothing
  if (result === 'not_in_library') return closest && share != null ? fill(copy.value.closest, { name: closest, share: percent(share) }) : ''
  // Without another name the numbers came closest to its own entry, clearly or not clearly enough.
  if (result === 'match' || !closest || share == null) return entry ? fill(copy.value.library, { name: entry }) : ''
  return fill(copy.value.closer, { name: closest, share: percent(share) })
})
const dates = computed(() => props.weeks.map(week => ({ value: week.id, label: day(week.date) })))

/* ----- The fingerprint */
const flat = Array.from({ length: NUMBERS }, () => 0)
const shapes = computed(() => {
  const drawing = model.value.drawing
  return {
    now: drawing ? shape(drawing.now) : flat, library: drawing?.expected ? shape(drawing.expected) : null,
    // Only a result that is no match needs the other model that came closer.
    other: drawing?.other_counts && model.value.result !== 'match' ? shape(drawing.other_counts) : null,
  }
})
const top = computed(() => Math.max(0.01, ...[shapes.value.now, shapes.value.library, shapes.value.other].flatMap(list => list ?? []).map(Math.abs)))
const goal = computed(() => new Map(Object.entries(shapes.value).map(([key, list]) => [key, (list ?? flat).map(value => value / top.value * REACH)])))
const { now: glide } = useGlide(() => goal.value, value => value.map(() => 0), phase)
const degrees = 360 / NUMBERS, at = (place: number) => (place + 0.5) * degrees
const line = (list: number[]) => `M${list.map((value, place) => polar(BASE + value, at(place)).join(' ')).join('L')}Z`
const drawn = computed(() => {
  const of = (key: string) => glide.value.get(key) ?? flat
  return {
    now: of('now').map((value, place) => ray(BASE, BASE + value, at(place))).join(''),
    library: shapes.value.library && `${line(of('library'))}${arc(BASE, 0, 360)}Z`,
    other: shapes.value.other && line(of('other')),
  }
})

/* ----- One number is read: the one under the pointer, else the one that came most often */
const number = ref<number | null>(null)
const read = computed(() => model.value.drawing ? number.value ?? shapes.value.now.indexOf(Math.max(...shapes.value.now)) + 1 : null)
/** How far out something of this half width and height may stand and keep 6 px to the ring of models, or 8 to the frame. */
function inside(angle: number, width: number, height: number) {
  const [x, y] = polar(1, angle).map(Math.abs) as [number, number]
  if (!wide.value) return Math.min(SCALE, (view.value - 8 * k.value - width) / Math.max(x, 0.01), (view.value - 8 * k.value - height) / Math.max(y, 0.01))
  const half = x * width + y * height, room = RING[0] - 6 * k.value
  return Math.min(SCALE, Math.sqrt(half * half - width * width - height * height + room * room) - half)
}
const hand = computed(() => {
  if (!read.value) return null
  const angle = at(read.value - 1), r = inside(angle, FLAG[0] * k.value, FLAG[1] * k.value), [x, y] = polar(r, angle)
  return { n: read.value, share: signed(shapes.value.now[read.value - 1]!), x, y, line: ray(FIELD[1] + 5, r, angle) }
})
const scale = computed(() => [1, 50, 100, 150, 200, 250, 300, 350].map(n => {
  const angle = at(n - 1), [x, y] = polar(inside(angle, 12 * k.value, 7 * k.value), angle), apart = Math.abs(n - (read.value ?? -NUMBERS))
  return { n, x, y, near: Math.min(apart, NUMBERS - apart) < (wide.value ? 11 : 17) }
}).filter(mark => mark.n !== 350 || wide.value))
function follow(event: PointerEvent) {
  const box = plate.value?.getBoundingClientRect()
  if (!box?.width || !model.value.drawing) return
  const x = (event.clientX - box.left - box.width / 2) * 2 * view.value / box.width, y = (event.clientY - box.top - box.height / 2) * 2 * view.value / box.width
  const r = Math.hypot(x, y)
  number.value = r > FIELD[1] && r < (wide.value ? RING[0] : view.value) ? Math.floor((Math.atan2(x, -y) * 180 / Math.PI + 360) % 360 / degrees) + 1 : null
}

/** What a finger marked stays until it presses elsewhere (owner, 25 December 2026). */
function away() { number.value = null }
useEventListener(document, 'pointerdown', event => { if (event.pointerType === 'touch' && !(event.target as Element).closest?.('.check-dial')) away() }, true)

/* ----- The questions */
const fields = computed(() => model.value.marks.map((mark, place, all) => {
  const unit = 360 / all.length, from = place * unit + 1.6, to = (place + 1) * unit - 1.6
  const corner = (r: number, angle: number) => polar(r, angle).join(' ')
  return {
    ...mark, title: `${word(copy.value.names, mark.id)} · ${copy.value.states[mark.state]}`, room: sector(FIELD[0], FIELD[1], from, to),
    cross: mark.state === 'wrong' ? `M${corner(FIELD[0], from)}L${corner(FIELD[1], to)}M${corner(FIELD[0], to)}L${corner(FIELD[1], from)}` : '',
  }
}))

/* ----- The models: lamp and name stand in the middle of their field, upright in both halves */
const letters = computed(() => props.week.models.length > 10 ? { size: 12, width: 7.2 } : { size: 14, width: 8.4 })
const rooms = computed(() => props.week.models.map((entry, place, all) => {
  const unit = 360 / all.length, middle = place * unit, r = (RING[0] + RING[1]) / 2, low = middle > 95 && middle < 265
  const angle = (length: number) => length * k.value / r * 180 / Math.PI
  const words = angle(entry.name.length * letters.value.width), whole = words + angle(16), side = low ? -1 : 1
  const lampAt = middle - side * (whole / 2 - angle(4)), word = middle + side * (whole - words) / 2, room = words / 2 + 3, lamp = LAMPS[entry.result]
  return {
    name: entry.name, on: entry.name === model.value.name, lamp, said: `${entry.name}, ${copy.value.results[entry.result]}, ${score(entry)}`,
    floor: sector(RING[0], RING[1], middle - unit / 2, middle + unit / 2), focus: sector(RING[0] + 4, RING[1] - 4, middle - unit / 2 + 0.8, middle + unit / 2 - 0.8),
    path: (low ? arcBack : arc)(r, word - room, word + room), lampAt: `rotate(${lampAt}) translate(0 ${-r}) rotate(${low ? 180 : 0}) scale(${k.value})`,
  }
}))
function step(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const all = [...root.value!.querySelectorAll<SVGGElement>('.check-room')], here = all.findIndex(element => element.dataset.name === model.value.name)
  const next = ({ ArrowRight: here + 1, ArrowDown: here + 1, ArrowLeft: here - 1, ArrowUp: here - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[event.key]
  if (next == null) return
  event.preventDefault()
  const element = all[(next + all.length) % all.length]!
  name.value = element.dataset.name!
  element.focus({ preventScroll: true })
}
</script>
