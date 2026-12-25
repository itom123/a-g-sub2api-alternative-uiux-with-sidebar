<template>
  <!-- A6. A wall of gauges (pack: C01, C02): the needle is the output price, the arc the input price. The needle of the gauge
       that is pointed at shows on all others as a ghost, so one look compares a model with the whole wall. -->
  <div ref="root" class="ins ins-wall" :data-set="phase" data-flow="grid" data-testid="instrument-dials" @keydown="moveBetween" @pointerleave="board.point(null)">
    <section v-for="section in board.sections.value" :key="section.platform" class="ins-section">
      <ProviderHead :section="section" />
      <div class="ins-gauges" :style="{ '--columns': columns }">
        <button v-for="(item, index) in section.items" :key="item.key" type="button" class="ins-gauge" :data-ins="item.key" :data-on="board.active.value === item.key || undefined" :style="{ '--i': index }" @click="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)" @pointerenter="board.point(item.key)">
          <span class="ins-gauge-face">
            <svg class="ins-plot" viewBox="-88 -84 176 156" aria-hidden="true">
              <path class="ins-gauge-ticks" :d="ticks" /><path class="ins-gauge-strong" :d="strong" />
              <path class="ins-gauge-arc" pathLength="1" :d="arc" :style="{ '--share': scale(board.money(item.offer.prices.input)) }" />
              <path v-if="ghost != null && board.active.value !== item.key" class="ins-gauge-ghost" d="M0 -38V-60" :style="{ '--turn': `${turn(ghost)}deg` }" />
              <path class="ins-gauge-needle" d="M0 -36V-60" :style="{ '--turn': `${turn(item.offer.prices.output)}deg` }" />
              <text class="ins-gauge-word" x="-50" y="68" text-anchor="middle">{{ domain.min }}</text><text class="ins-gauge-word" x="50" y="68" text-anchor="middle">{{ domain.max }}</text>
            </svg>
            <span class="ins-gauge-read"><strong><PriceText :usd="item.offer.prices.output" /></strong><small><PriceText :usd="item.offer.prices.input" /></small></span>
          </span>
          <ModelName :item="item" />
        </button>
        <span v-for="rest in (columns - section.items.length % columns) % columns" :key="`rest-${rest}`" class="ins-gauge-blank" aria-hidden="true" />
      </div>
    </section>
    <UndrawnList />
    <footer class="ins-foot" aria-hidden="true"><span><i class="ins-key-needle" />{{ copy.output }}</span><span><i class="ins-key-arc" />{{ copy.input }}</span></footer>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { moveBetween, useBoard } from '../board'
import { decades, logScale, logTicks } from '../instruments'
import { useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal, useWidth } from '../reveal'

const SWEEP = 270
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(root, 1118)
const columns = computed(() => width.value >= 960 ? 4 : width.value >= 680 ? 3 : 2)
const domain = computed(() => decades(board.items.value.flatMap(item => [item.offer.prices.input, item.offer.prices.output].map(board.money))))
const scale = computed(() => logScale(domain.value.min, domain.value.max))
const turn = (usd: number | null) => scale.value(board.money(usd)) * SWEEP - SWEEP / 2
const polar = (r: number, at: number) => { const angle = (at * SWEEP - SWEEP / 2) * Math.PI / 180; return `${(Math.sin(angle) * r).toFixed(2)} ${(-Math.cos(angle) * r).toFixed(2)}` }
/** The lines of the gauge are the lines of the scale: 1 to 9 of every decade, not an even ornament. */
const lines = (levels: number[], length: number) => logTicks(domain.value.min, domain.value.max).filter(tick => levels.includes(tick.level)).map(tick => `M${polar(74, tick.at)}L${polar(74 - length, tick.at)}`).join('')
const ticks = computed(() => lines([2], 5) + lines([1], 8))
const strong = computed(() => lines([0], 12))
const arc = `M${polar(48, 0)}A48 48 0 1 1 ${polar(48, 1)}`
const ghost = computed(() => board.items.value.find(item => item.key === board.active.value)?.offer.prices.output ?? null)
</script>
