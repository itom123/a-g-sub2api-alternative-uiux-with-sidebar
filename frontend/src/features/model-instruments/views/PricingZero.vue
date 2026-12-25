<template>
  <!-- D1. Every price against its reference (pack: C10, E10, P30). A needle on the zero is right; whatever is off stands
       first, with its difference written out. On opening the needles swing in and come to rest. -->
  <div ref="root" class="ins ins-zero" :data-set="phase" data-testid="instrument-zero" @keydown="moveBetween">
    <dl class="ag-rooms ag-figures" style="--ag-rooms: 3">
      <div><dt>{{ copy.zero }}</dt><dd><GlitchValue :value="right" /></dd></div><div><dt>{{ copy.off }}</dt><dd :data-tone="wrong ? 'warn' : undefined"><GlitchValue :value="wrong" /></dd></div><div><dt>{{ copy.noReference }}</dt><dd><GlitchValue :value="rows.length - right - wrong" /></dd></div>
    </dl>
    <div class="ins-axis" data-sticky>
      <span class="ins-axis-side">{{ copy.difference }}</span>
      <div ref="track" class="ins-axis-track" aria-hidden="true">
        <svg class="ins-plot" v-if="width" :width="width" height="40" :viewBox="`0 0 ${width} 40`"><path v-for="step in 41" :key="step" :d="`M${line((step - 1) / 40)} 40V${(step - 1) % 10 === 0 ? 26 : (step - 1) % 5 === 0 ? 31 : 35}`" /></svg>
        <span v-for="mark in marks" :key="mark" class="ins-axis-word" :data-edge="mark === -limit ? 'start' : mark === limit ? 'end' : undefined" :style="{ '--x': place(mark) }">{{ percent(mark, 0) }}</span>
      </div>
      <span class="ins-axis-unit">{{ copy.unitUsd }}</span>
    </div>
    <section v-for="section in sections" :key="section.platform" class="ins-section">
      <header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header>
      <ul class="ins-rows">
        <li v-for="(row, index) in section.rows" :key="row.item.key">
          <button type="button" class="ins-row" :data-ins="row.item.key" :data-tone="row.worst ? 'warn' : undefined" :style="{ '--i': index }" :aria-label="`${row.item.name}: ${row.worst == null ? copy.noReference : row.worst === 0 ? copy.zero : written(row.faults).join('; ')}`" @click="board.open(row.item.key)">
            <ModelName :item="row.item" />
            <span class="ins-track" data-zero><i class="ins-zero-line" /><i class="ins-zero-mark" /><template v-if="row.worst != null"><i v-for="needle in row.needles" :key="needle" class="ins-zero-needle" :data-off="needle !== 0 || undefined" :data-beyond="needle > limit ? 'over' : needle < -limit ? 'under' : undefined" :style="{ '--x': place(needle) }" /></template></span>
            <span class="ins-row-price"><span v-if="row.worst" class="ins-zero-word"><i class="ins-lamp" data-state="warn" /><span><span v-for="line in written(row.faults)" :key="line">{{ line }}</span></span></span><span v-else-if="row.worst == null" class="ins-quiet">{{ copy.noReference }}</span><template v-else>{{ usd(row.item.offer.pricing.input_price) }}<Icon name="arrowRight" size="2xs" /><b>{{ usd(row.item.offer.pricing.output_price) }}</b></template></span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { moveBetween, useBoard } from '../board'
import { deviation, type Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import { useReveal, useWidth } from '../reveal'

const limit = 0.2
const marks = [-0.2, -0.1, 0, 0.1, 0.2]
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const phase = useReveal(root, 1500)
const width = useWidth(track)
const line = (at: number) => Math.min(width.value - 0.5, Math.max(0.5, Math.round(at * width.value) + 0.5))
const place = (value: number) => (Math.min(limit, Math.max(-limit, value)) + limit) / (2 * limit)
const percent = (value: number, digits = 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Number((Math.abs(value) * 100).toFixed(digits))}%`
const usd = (price: number | null) => price == null ? '—' : `$${Number((price * 1e6).toPrecision(4))}`
interface Fault { group: string; text: string }
/** Every group is checked, not only the cheapest: a group can have a price card of its own. */
function read(item: Instrument) {
  const values = new Set<number>()
  const faults: Fault[] = []
  for (const { group, pricing, official } of item.offers.filter(offer => !offer.served)) {
    const found = ([['input', pricing.input_price, official?.input_price], ['output', pricing.output_price, official?.output_price], ['cache', pricing.cache_read_price, official?.cache_read_price]] as const)
      .map(([kind, charged, reference]) => ({ kind, value: deviation(charged, reference) })).filter((entry): entry is { kind: 'input' | 'output' | 'cache'; value: number } => entry.value != null)
    for (const entry of found) values.add(Number(entry.value.toFixed(6)))
    const off = found.filter(entry => entry.value !== 0)
    if (!off.length) continue
    const same = off.length === found.length && off.every(entry => Math.abs(entry.value - off[0]!.value) < 1e-6)
    faults.push({ group, text: same ? percent(off[0]!.value) : off.map(entry => `${copy.value[entry.kind]} ${percent(entry.value)}`).join(' · ') })
  }
  const needles = [...values]
  return { item, needles, faults, worst: needles.length ? needles.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0) : null }
}
/** Groups with the same fault are named once. */
const written = (faults: Fault[]) => [...new Set(faults.map(fault => fault.text))].map(text => { const names = faults.filter(fault => fault.text === text).map(fault => fault.group); return `${names.length > 2 ? fill(copy.value.groupsWithIt, { n: names.length }) : names.join(', ')} ${text}` })
const sections = computed(() => board.sections.value.map(section => ({ ...section, rows: section.items.filter(item => !item.served).map(read).sort((a, b) => Math.abs(b.worst ?? 0) - Math.abs(a.worst ?? 0)) })).filter(section => section.rows.length))
const rows = computed(() => sections.value.flatMap(section => section.rows))
const right = computed(() => rows.value.filter(row => row.worst === 0).length)
const wrong = computed(() => rows.value.filter(row => row.worst).length)
</script>
