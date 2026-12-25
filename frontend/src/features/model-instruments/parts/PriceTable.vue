<template>
  <!-- Every other price of one model: a row for each kind of token, a column for each length of context. Input and output are
       not here, the figures beside it say them. One switch turns all of it into the provider's own prices and back. -->
  <table class="ins-sheet">
    <thead><tr>
      <th scope="col"><button type="button" class="ins-swap" :aria-pressed="official" :disabled="!known" :title="copy.officialHint" @click="official = !official"><span :data-on="!official || undefined">{{ copy.paid }}</span><span :data-on="official || undefined">{{ copy.official }}</span></button></th>
      <template v-if="sheet.tiers.length"><th v-for="tier in sheet.tiers" :key="tier" scope="col" :title="sheet.marginal ? copy.marginal : copy.wholeRequest">{{ tier }}</th></template><th v-else scope="col"><span class="sr-only">{{ official ? copy.official : copy.paid }}</span></th>
      <td v-for="empty in spare" :key="`empty-${empty}`" aria-hidden="true" />
    </tr></thead>
    <tbody>
      <tr v-for="row in rows" :key="row.key"><th scope="row">{{ priceWord(row.key, offer.platform) }}</th><td v-for="(price, index) in official ? row.official : row.paid" :key="index"><PriceText :usd="price" /></td><td v-for="empty in spare" :key="`empty-${empty}`" aria-hidden="true" /></tr>
      <tr v-for="[level, factor] in sheet.efforts" :key="level"><th scope="row">{{ fill(copy.effort, { level }) }}</th><td :colspan="Math.max(1, sheet.tiers.length, columns ?? 0)">×{{ factor }}</td></tr>
    </tbody>
  </table>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Offer } from '../instruments'
import { fill, useCopy, usePriceWord } from '../messages'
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
const priceWord = usePriceWord()
const official = ref(false)
const sheet = computed(() => priceSheet(props.offer.source, props.offer.rate))
const spare = computed(() => Math.max(0, (props.columns ?? 0) - Math.max(1, sheet.value.tiers.length)))
const rows = computed(() => {
  const none = (sheet.value.tiers.length ? sheet.value.tiers : ['']).map(() => null)
  const all = props.keys ? props.keys.map(key => sheet.value.rows.find(row => row.key === key) ?? { key, paid: none, official: none }) : sheet.value.rows
  return all.filter(row => row.key !== 'input' && row.key !== 'output')
})
const known = computed(() => rows.value.some(row => row.official.some(price => price != null)))
watch(known, value => { if (!value) official.value = false })
</script>
