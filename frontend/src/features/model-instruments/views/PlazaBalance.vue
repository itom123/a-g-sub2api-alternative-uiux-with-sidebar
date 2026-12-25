<template>
  <!-- A5. A balance in characters (pack: M09, M11, C10): the name on the axis, what goes in on its left, what comes out on
       its right. The beam at the foot tilts to the weight of the model that is pointed at. -->
  <div ref="root" class="ins ins-balance" :data-set="phase" data-testid="instrument-balance" @keydown="moveBetween" @pointerleave="board.point(null)">
    <section v-for="section in board.sections.value" :key="section.platform" class="ins-section">
      <ProviderHead :section="section"><template #left>{{ copy.input }}</template><template #right>{{ copy.output }}</template></ProviderHead>
      <ul class="ins-rows">
        <li v-for="(item, index) in section.items" :key="item.key">
          <button type="button" class="ins-scale" :data-ins="item.key" :data-on="board.active.value === item.key || undefined" :style="{ '--i': index }" @click="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)" @pointerenter="board.point(item.key)">
            <span class="ins-scale-side" data-side="in"><PriceText :usd="item.offer.prices.input" /><span class="ins-chars" aria-hidden="true">{{ bar(item.offer.prices.input, true) }}</span></span>
            <ModelName :item="item" />
            <span class="ins-scale-side" data-side="out"><span class="ins-chars" aria-hidden="true">{{ bar(item.offer.prices.output) }}</span><PriceText :usd="item.offer.prices.output" /></span>
          </button>
        </li>
      </ul>
    </section>
    <UndrawnList />
    <footer class="ins-beam" aria-live="polite">
      <span class="ins-beam-word">{{ active ? active.name : currencyRate ? copy.unit : copy.unitUsd }}</span>
      <svg class="ins-plot" width="200" height="40" viewBox="0 0 200 40" aria-hidden="true">
        <path class="ins-plate-fine" :d="marks" />
        <g class="ins-beam-arm" :style="{ '--tilt': `${tilt}deg` }"><path d="M12 14H188" /><path d="M12 14v7M188 14v7" /></g>
        <path class="ins-beam-foot" d="M100 14l7 14h-14z" />
      </svg>
      <span class="ins-beam-word">{{ active && ratio ? fill(copy.ratio, { n: ratio }) : fill(copy.step, { n: perDecade }) }}</span>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { currencyRate } from '@/utils/currency'
import { moveBetween, useBoard } from '../board'
import { decades, logScale } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal, useWidth } from '../reveal'

const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(root, 1118)
const domain = computed(() => decades(board.items.value.flatMap(item => [item.offer.prices.input, item.offer.prices.output].map(board.money))))
const scale = computed(() => logScale(domain.value.min, domain.value.max))
/** As many characters as a side holds beside its price; a cut bar would lie about the price. */
const perDecade = computed(() => Math.max(3, Math.min(12, Math.floor(((width.value < 768 ? width.value / 2 - 24 : (width.value - 208) / 2 - 24) - 76) / 8.5 / domain.value.count))))
function bar(usd: number | null, mirrored = false) {
  if (usd == null) return ''
  const count = Math.max(1, Math.round(scale.value(board.money(usd)) * perDecade.value * domain.value.count))
  const text = `${'|'.repeat(count - 1)}+`
  return mirrored ? `+${'|'.repeat(count - 1)}` : text
}
const active = computed(() => board.items.value.find(item => item.key === board.active.value))
const weight = computed(() => { const prices = active.value?.offer.prices; return prices?.input && prices.output ? prices.output / prices.input : null })
const ratio = computed(() => weight.value == null ? '' : Number(weight.value.toFixed(1)).toString())
/** Ten times is ten degrees. */
const tilt = computed(() => weight.value == null ? 0 : Math.max(-10, Math.min(10, Math.log10(weight.value) * 10)))
const marks = [-10, -5, 0, 5, 10].map(degrees => { const turn = degrees * Math.PI / 180; const point = (r: number) => `${(100 + Math.cos(turn) * r).toFixed(1)} ${(14 + Math.sin(turn) * r).toFixed(1)}`; const left = (r: number) => `${(100 - Math.cos(turn) * r).toFixed(1)} ${(14 - Math.sin(turn) * r).toFixed(1)}`; return `M${point(92)}L${point(98)}M${left(92)}L${left(98)}` }).join('')
</script>
