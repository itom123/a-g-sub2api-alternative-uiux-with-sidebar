<template>
  <!-- A1. One ruler for every provider (pack: C09, E10). A bar runs from what goes in to what comes out, a thin line back to
       the cached price. The ruler stays in view; a crosshair reads any price on it and holds on to the end of a bar. -->
  <div ref="root" class="ins ins-ruler" :data-set="phase" data-testid="instrument-ruler" @keydown="moveBetween">
    <div class="ins-axis" data-sticky>
      <div class="ag-segmented ag-segmented-sm ins-axis-tool" role="group" :aria-label="copy.scale">
        <button type="button" :aria-pressed="log" @click="log = true">{{ copy.log }}</button>
        <button type="button" :aria-pressed="!log" @click="log = false">{{ copy.linear }}</button>
      </div>
      <div ref="track" class="ins-axis-track" aria-hidden="true">
        <svg class="ins-plot" v-if="width" :width="width" height="40" :viewBox="`0 0 ${width} 40`"><path v-for="tick in ticks" :key="`${log}-${tick.value}`" :d="`M${x(tick.at)} 40V${40 - [14, 9, 5][tick.level]!}`" /></svg>
        <span v-for="tick in ticks.filter(tick => tick.level === 0)" :key="tick.value" class="ins-axis-word" :data-edge="tick.at === 0 ? 'start' : tick.at === 1 ? 'end' : undefined" :data-off="flags.length > 0 || undefined" :style="{ '--x': tick.at }">{{ board.sign.value }}{{ plain(tick.value) }}</span>
        <span v-for="flag in flags" :key="flag.kind" class="ins-flag" :data-kind="flag.kind" :data-edge="flag.at < 0.06 ? 'start' : flag.at > 0.94 ? 'end' : undefined" :style="{ '--x': flag.at }"><b>{{ flag.text }}</b></span>
      </div>
      <span class="ins-key" aria-hidden="true">{{ copy.cache }}<i data-thin />{{ copy.input }}<i />{{ copy.output }}</span>
    </div>
    <div ref="field" class="ins-ruler-field" @pointermove="follow" @pointerleave="leave">
      <section v-for="section in board.sections.value" :key="section.platform" class="ins-section">
        <ProviderHead :section="section" />
        <ul class="ins-rows">
          <li v-for="(item, index) in section.items" :key="item.key">
            <button type="button" class="ins-row" :data-ins="item.key" :data-on="board.active.value === item.key || hits.has(item.key) || undefined" :style="{ '--i': index }" :aria-label="say(item)" @click="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)" @pointerenter="enter($event, item.key)">
              <ModelName :item="item" />
              <span class="ins-track" :style="ends(item)">
                <i v-for="line in inner" :key="line" class="ins-track-line" :style="{ '--x': line }" />
                <i v-if="item.offer.prices.cacheRead" class="ins-track-cache" /><i class="ins-track-bar" /><i class="ins-track-cap" data-end="in" /><i class="ins-track-cap" data-end="out" />
              </span>
              <span class="ins-row-price"><PriceText :usd="item.offer.prices.input" /><Icon name="arrowRight" size="2xs" /><b><PriceText :usd="item.offer.prices.output" /></b></span>
            </button>
          </li>
        </ul>
      </section>
      <span v-if="cross != null" class="ins-cross" aria-hidden="true"><i :style="{ '--x': cross }" /></span>
    </div>
    <UndrawnList />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { moveBetween, useBoard } from '../board'
import { decades, linearScale, linearTicks, logScale, logTicks, priceDigits, type Instrument } from '../instruments'
import { useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal, useWidth } from '../reveal'

const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const field = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(track)
const log = ref(true)
const plain = (value: number) => Number(value.toPrecision(3)).toString()
const x = (at: number) => Math.min(width.value - 0.5, Math.max(0.5, Math.round(at * width.value) + 0.5))

const values = computed(() => board.items.value.flatMap(item => Object.values(item.offer.prices).map(board.money)))
const domain = computed(() => decades(values.value))
const even = computed(() => linearTicks(Math.max(...values.value.map(value => value ?? 0), 0.01)))
const ticks = computed(() => log.value ? logTicks(domain.value.min, domain.value.max) : even.value)
const scale = computed(() => log.value ? logScale(domain.value.min, domain.value.max) : linearScale(even.value.at(-1)!.value))
const inner = computed(() => ticks.value.filter(tick => tick.level === 0 && tick.at > 0 && tick.at < 1).map(tick => tick.at))
function ends(item: Instrument) {
  const { input, output, cacheRead } = item.offer.prices
  return { '--c': scale.value(board.money(cacheRead ?? input)), '--a': scale.value(board.money(input ?? output)), '--b': scale.value(board.money(output ?? input)) }
}
const say = (item: Instrument) => `${item.name}: ${copy.value.input} ${board.price(item.offer.prices.input)}, ${copy.value.output} ${board.price(item.offer.prices.output)}, ${copy.value.cache} ${board.price(item.offer.prices.cacheRead)}`

/** The crosshair: free over the scale, and held by the end of a bar that is nearer than six pixels. */
const cross = ref<number | null>(null)
const hits = ref(new Set<string>())
function enter(event: PointerEvent, key: string) { if (event.pointerType === 'mouse') board.point(key) }
function leave() { cross.value = null; hits.value = new Set(); board.point(null) }
function follow(event: PointerEvent) {
  const box = track.value?.getBoundingClientRect()
  if (!box || event.pointerType !== 'mouse') return
  const at = (event.clientX - box.left) / box.width
  if (at < -0.01 || at > 1.01) { cross.value = null; if (hits.value.size) hits.value = new Set(); return }
  const near = 6 / box.width
  let best: number | null = null
  for (const item of board.items.value) for (const usd of [item.offer.prices.input, item.offer.prices.output]) {
    const end = scale.value(board.money(usd))
    if (Math.abs(end - at) < near && (best == null || Math.abs(end - at) < Math.abs(best - at))) best = end
  }
  cross.value = best ?? Math.min(1, Math.max(0, at))
  hits.value = best == null ? new Set() : new Set(board.items.value.filter(item => [item.offer.prices.input, item.offer.prices.output].some(usd => Math.abs(scale.value(board.money(usd)) - best!) < 1e-6)).map(item => item.key))
}
function valueAt(at: number) {
  return log.value ? domain.value.min * (domain.value.max / domain.value.min) ** at : at * even.value.at(-1)!.value
}
const flags = computed(() => {
  if (cross.value != null) return [{ kind: 'cross', at: cross.value, text: `${board.sign.value}${priceDigits(valueAt(cross.value))}` }]
  const item = board.items.value.find(entry => entry.key === board.active.value)
  if (!item) return []
  const { input, output } = item.offer.prices
  return [{ kind: 'in', usd: input }, { kind: 'out', usd: output }].filter(end => end.usd != null).map(end => ({ kind: end.kind, at: scale.value(board.money(end.usd)), text: board.price(end.usd) }))
})
</script>
