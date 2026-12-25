<template>
  <!-- A2. A range plate for each provider (pack: C07, H01, H04): the rings are prices, each model a spoke from input to
       output. The middle reads the model that is pointed at, on the plate or in the list; a ring follows the pointer. -->
  <div ref="root" class="ins ins-plates" :data-set="phase" data-testid="instrument-plate" @keydown="moveBetween">
   <div class="ag-rooms" data-stack :style="{ '--ag-rooms': evenColumns(board.sections.value.length, 3) }">
    <section v-for="section in board.sections.value" :key="section.platform" class="ins-plate-room">
      <header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header>
      <div class="ins-plate" @pointermove="ring($event, section)" @pointerleave="leave">
        <svg class="ins-plot" viewBox="-180 -180 360 360" aria-hidden="true">
          <path v-if="activeHere(section)" class="ins-slice" :d="wedge(section)" :style="{ '--turn': `${angle(section, section.items.findIndex(item => item.key === board.active.value))}deg` }" />
          <path class="ins-plate-fine" d="M0 -166V-62M0 62V166M-166 0H-62M62 0H166" />
          <circle v-for="(decade, index) in rings" :key="decade" r="0" :style="{ r: `${radius(decade)}px`, '--i': index }" :class="index === rings.length - 1 ? 'ins-plate-rim' : 'ins-plate-fine'" />
          <path class="ins-plate-ticks" :d="teeth" />
          <circle v-if="cursor?.platform === section.platform" class="ins-plate-cursor" :r="cursor.r" />
          <g v-for="(item, index) in section.items" :key="item.key" class="ins-spoke" :data-on="board.active.value === item.key || undefined" :data-off="activeHere(section) && board.active.value !== item.key || undefined" :style="{ '--turn': `${angle(section, index)}deg`, '--in': radius(board.money(item.offer.prices.input)), '--out': radius(board.money(item.offer.prices.output)), '--i': index }" @pointerenter="board.point(item.key)" @click="board.open(item.key)">
            <path class="ins-spoke-hit" :d="wedge(section)" />
            <line class="ins-spoke-line" x1="0" x2="0" y1="0" y2="-1" />
            <circle class="ins-spoke-dot" r="5" />
          </g>
          <g v-for="(item, index) in section.items" :key="`n-${item.key}`" class="ins-spoke-number" :data-on="board.active.value === item.key || undefined" :transform="`translate(${place(section, index)})`"><rect x="-10" y="-9" width="20" height="18" /><text y="4">{{ index + 1 }}</text></g>
          <text v-for="decade in rings" :key="`t-${decade}`" class="ins-plate-word" x="5" :y="-radius(decade) + 12">{{ board.sign.value }}{{ decade }}</text>
        </svg>
        <div class="ins-plate-middle" aria-live="polite">
          <template v-if="readout(section)"><small>{{ readout(section)!.top }}</small><strong><GlitchValue :value="readout(section)!.value" /></strong><small>{{ readout(section)!.below }}</small></template>
        </div>
      </div>
      <ol class="ins-credits">
        <li v-for="(item, index) in section.items" :key="item.key"><button type="button" :data-ins="item.key" :data-on="board.active.value === item.key || undefined" @click="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)" @pointerenter="board.point(item.key)" @pointerleave="board.point(null)"><span class="ins-credits-number">{{ index + 1 }}</span><ModelName :item="item" /><PriceText :usd="item.offer.prices.output" /></button></li>
      </ol>
    </section>
   </div>
   <UndrawnList />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { moveBetween, useBoard } from '../board'
import { decades, evenColumns, logScale, priceDigits, type InstrumentSection } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal } from '../reveal'

const INNER = 62, OUTER = 140, RIM = 162
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const domain = computed(() => decades(board.items.value.flatMap(item => [item.offer.prices.input, item.offer.prices.output].map(board.money))))
const scale = computed(() => logScale(domain.value.min, domain.value.max))
const rings = computed(() => Array.from({ length: domain.value.count + 1 }, (_, index) => Number((domain.value.min * 10 ** index).toPrecision(3))))
const radius = (value: number | null) => INNER + scale.value(value) * (OUTER - INNER)
const angle = (section: InstrumentSection, index: number) => (index + 0.5) / section.items.length * 360
const polar = (r: number, degrees: number) => { const turn = degrees * Math.PI / 180; return [Math.sin(turn) * r, -Math.cos(turn) * r].map(value => value.toFixed(2)).join(' ') }
const place = (section: InstrumentSection, index: number) => polar(RIM, angle(section, index))
/** The whole slice answers the pointer, not only its four-pixel spoke. */
function wedge(section: InstrumentSection) {
  const half = Math.min(60, 180 / section.items.length)
  return `M${polar(INNER, -half)}L${polar(RIM + 14, -half)}A${RIM + 14} ${RIM + 14} 0 0 1 ${polar(RIM + 14, half)}L${polar(INNER, half)}Z`
}
const teeth = Array.from({ length: 72 }, (_, index) => `M${polar(OUTER, index * 5)}L${polar(OUTER + (index % 6 ? 3 : 7), index * 5)}`).join('')
const activeHere = (section: InstrumentSection) => section.items.some(item => item.key === board.active.value)

const cursor = ref<{ platform: string; r: number } | null>(null)
function ring(event: PointerEvent, section: InstrumentSection) {
  if (event.pointerType !== 'mouse') return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const r = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) * 360 / box.width
  cursor.value = r >= INNER && r <= OUTER ? { platform: section.platform, r: Math.round(r * 2) / 2 } : null
  if (r < INNER) board.point(null)
}
function leave() { cursor.value = null; board.point(null) }
function readout(section: InstrumentSection) {
  const item = section.items.find(entry => entry.key === board.active.value)
  if (item) return { top: item.name, value: board.price(item.offer.prices.output), below: `${copy.value.input} ${board.price(item.offer.prices.input)}` }
  if (cursor.value?.platform === section.platform) {
    const value = domain.value.min * (domain.value.max / domain.value.min) ** ((cursor.value.r - INNER) / (OUTER - INNER))
    return { top: '', value: `${board.sign.value}${priceDigits(value)}`, below: '' }
  }
  const offer = section.offer
  return { top: offer?.group ?? '', value: String(section.items.length), below: fill(copy.value.models, { n: '' }).trim() }
}
</script>
