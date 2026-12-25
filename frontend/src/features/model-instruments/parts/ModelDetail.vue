<template>
  <!-- Everything the picture leaves out, in the order of the bill: the three prices, what changes them, where to have
       them, how the model did today. Used in the sheet and in the open drawer. -->
  <div class="ins-detail ag-sections">
    <p v-if="offer.served" class="ins-detail-line">{{ fill(copy.served, { model: offer.served }) }}</p>
    <dl class="ag-rooms ag-figures" style="--ag-rooms: 3">
      <div v-for="figure in figures" :key="figure.label"><dt>{{ figure.label }}</dt><dd><PriceText :usd="figure.usd" /></dd></div>
    </dl>
    <table v-if="tiers.length > 1" class="ins-table">
      <thead><tr><th scope="col">{{ copy.context }}</th><th scope="col">{{ copy.input }}</th><th scope="col">{{ copy.output }}</th><th scope="col">{{ copy.cache }}</th></tr></thead>
      <tbody><tr v-for="tier in tiers" :key="tier.name"><th scope="row">{{ tier.name }}</th><td><PriceText :usd="tier.input" /></td><td><PriceText :usd="tier.output" /></td><td><PriceText :usd="tier.cache" /></td></tr></tbody>
    </table>
    <dl v-if="writes.length" class="ins-facts"><div v-for="write in writes" :key="write.label"><dt>{{ copy.cacheWrite }} · {{ write.label }}</dt><dd><PriceText :usd="write.usd" /></dd></div></dl>
    <section v-if="offer.time" class="ins-detail-peak"><h4>{{ copy.peak }}</h4><PeakLine :time="offer.time" /></section>
    <table class="ins-table" data-offers>
      <thead><tr><th scope="col">{{ copy.group }}</th><th scope="col">{{ copy.rate }}</th><th scope="col">{{ copy.input }}</th><th scope="col">{{ copy.output }}</th></tr></thead>
      <tbody>
        <tr v-for="other in item.offers" :key="other.groupId" :data-on="other.groupId === offer.groupId || undefined">
          <th scope="row"><button type="button" :aria-pressed="other.groupId === offer.groupId" @click="chosen = other.groupId"><span class="ins-dot" aria-hidden="true" />{{ other.group }}<small v-if="other.served && !offer.served"><Icon name="arrowRight" size="2xs" />{{ other.served }}</small></button></th>
          <td>{{ other.rate }}×</td><td>{{ board.price(other.prices.input) }}</td><td>{{ board.price(other.prices.output) }}</td>
        </tr>
      </tbody>
    </table>
    <section v-if="status" class="ins-detail-status">
      <StatusStrip :cells="status.cells" :label="said" :marked="marked" @point="point" />
      <p><span>{{ copy.last24h }}</span><span v-if="status.first != null">{{ copy.firstToken }} <b>{{ seconds(status.first) }}</b></span></p>
      <CursorTip :lines="tip" :at="place" @away="point(-1, null)" />
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { contextTier } from '@/components/modelPlaza/priceFigure'
import { resolveIntervalPrices } from '@/utils/pricing'
import { useBoard } from '../board'
import type { Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import { seconds, useStripTip } from '../strip'
import CursorTip from './CursorTip.vue'
import PeakLine from './PeakLine.vue'
import PriceText from './PriceText.vue'
import StatusStrip from './StatusStrip.vue'

const props = defineProps<{ item: Instrument }>()
const board = useBoard()
const copy = useCopy()
/** The group whose prices are written out: any offer can be looked at without leaving the model. */
const chosen = ref(props.item.offer.groupId)
watch(() => props.item, item => { chosen.value = item.offer.groupId })
const offer = computed(() => props.item.offers.find(entry => entry.groupId === chosen.value) ?? props.item.offer)
const paid = (usd: number | null | undefined) => usd == null ? null : usd * 1e6 * offer.value.rate
const figures = computed(() => [
  { label: copy.value.input, usd: offer.value.prices.input }, { label: copy.value.output, usd: offer.value.prices.output }, { label: copy.value.cache, usd: offer.value.prices.cacheRead },
])
const tiers = computed(() => (offer.value.pricing.intervals ?? []).map(interval => {
  const prices = resolveIntervalPrices(interval, offer.value.pricing)
  return { name: contextTier(interval.min_tokens, interval.max_tokens), input: paid(prices.input_price), output: paid(prices.output_price), cache: paid(prices.cache_read_price) }
}))
const writes = computed(() => {
  const { cache_write_price: short, cache_write_1h_price: hour, cache_write_12h_price: long } = offer.value.pricing
  return [
    // OpenAI keeps a written cache for 30 minutes, Anthropic for five.
    { label: offer.value.platform === 'openai' ? copy.value.keep30m : copy.value.keep5m, usd: paid(short) },
    { label: copy.value.keep1h, usd: paid(hour) }, { label: copy.value.keep12h, usd: paid(long) },
  ].filter(entry => entry.usd != null)
})
const status = computed(() => board.status(props.item))
const { marked, place, tip, point, said } = useStripTip(status, () => props.item.name)
</script>
