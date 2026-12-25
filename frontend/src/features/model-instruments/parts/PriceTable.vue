<template>
  <!-- Every price of one model: a row for each kind of token, a column for each length of context. One switch turns all of
       them into the provider's own prices and back. -->
  <table class="ins-sheet" :data-tiers="sheet.tiers.length || undefined">
    <thead><tr>
      <th scope="col"><button type="button" class="ins-swap" :aria-pressed="official" :disabled="!known" :title="copy.officialHint" @click="official = !official"><span :data-on="!official || undefined">{{ copy.paid }}</span><span :data-on="official || undefined">{{ copy.official }}</span></button></th>
      <template v-if="sheet.tiers.length"><th v-for="tier in sheet.tiers" :key="tier" scope="col" :title="sheet.marginal ? copy.marginal : copy.wholeRequest">{{ tier }}</th></template><th v-else scope="col"><span v-if="sheet.flat">{{ copy.flat }}</span><span v-else class="sr-only">{{ official ? copy.official : copy.paid }}</span></th>
      <td v-for="empty in spare" :key="`empty-${empty}`" aria-hidden="true" />
    </tr></thead>
    <tbody>
      <tr v-for="row in rows" :key="row.key"><th scope="row">{{ label(row.key) }}</th><td v-for="(price, index) in official ? row.official : row.paid" :key="index"><PriceText :usd="price" /></td><td v-for="empty in spare" :key="`empty-${empty}`" aria-hidden="true" /></tr>
      <tr v-for="[level, factor] in sheet.efforts" :key="level"><th scope="row">{{ fill(copy.effort, { level }) }}</th><td :colspan="Math.max(1, sheet.tiers.length, columns ?? 0)">×{{ factor }}</td></tr>
    </tbody>
  </table>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Offer } from '../instruments'
import { fill, useCopy } from '../messages'
import { priceSheet, type SheetRowKey } from '../sheet'
import PriceText from './PriceText.vue'

const props = defineProps<{
  offer: Offer
  /** The rows of all models beside it: with them the table keeps its height from one model to the next. */
  keys?: SheetRowKey[]
  /** The most tiers of any of them: the first price stays in its column. */
  columns?: number
}>()
const copy = useCopy()
const official = ref(false)
const sheet = computed(() => priceSheet(props.offer.source, props.offer.rate))
const spare = computed(() => Math.max(0, (props.columns ?? 0) - Math.max(1, sheet.value.tiers.length)))
const rows = computed(() => props.keys ? props.keys.map(key => sheet.value.rows.find(row => row.key === key) ?? { key, paid: sheet.value.tiers.length ? sheet.value.tiers.map(() => null) : [null], official: sheet.value.tiers.length ? sheet.value.tiers.map(() => null) : [null] }) : sheet.value.rows)
const known = computed(() => sheet.value.rows.some(row => row.official.some(price => price != null)))
watch(known, value => { if (!value) official.value = false })
/** OpenAI keeps a written cache for 30 minutes, Anthropic for five. */
const label = (key: SheetRowKey) => ({
  input: copy.value.input, output: copy.value.output, cacheRead: copy.value.cacheRead, imageInput: copy.value.imageInput, imageOutput: copy.value.imageOutput,
  write: `${copy.value.write} ${props.offer.platform === 'openai' ? copy.value.keep30m : copy.value.keep5m}`, write1h: `${copy.value.write} ${copy.value.keep1h}`, write12h: `${copy.value.write} ${copy.value.keep12h}`,
})[key]
</script>
