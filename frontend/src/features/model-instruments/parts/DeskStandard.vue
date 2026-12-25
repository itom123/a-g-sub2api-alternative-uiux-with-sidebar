<template>
  <!-- One entry of the standard catalogue with everything it says: prices in both currencies, then what multiplies them. -->
  <article class="ins-standard" data-testid="standard-card">
    <header><PlatformIcon :platform="entry.platform" size="md" aria-hidden="true" /><h4>{{ entry.model }}</h4><button type="button" class="ins-socket-edit" :title="copy.copy" :aria-label="copy.copy" @click="board.copy(entry.model)"><Icon :name="board.copied.value === entry.model ? 'check' : 'copy'" size="sm" aria-hidden="true" /></button></header>
    <table>
      <tbody><tr v-for="row in rows" :key="row.word" :data-lead="row.lead || undefined"><th scope="row">{{ row.word }}</th><td><GlitchValue :value="row.yuan" /></td><td><GlitchValue :value="row.usd" /></td></tr></tbody>
      <tbody v-if="factors.length"><tr v-for="row in factors" :key="row.word"><th scope="row">{{ row.word }}</th><td colspan="2">{{ row.text }}</td></tr></tbody>
    </table>
    <footer><span>{{ sold ? fill(copy.soldIn, { n: sold }) : copy.soldNowhere }}</span><button v-if="sold" type="button" class="btn btn-secondary" @click="emit('trace')">{{ copy.trace }}</button></footer>
  </article>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { StandardPricingCatalogItem } from '@/api/admin/channels'
import GlitchValue from '@/components/common/GlitchValue.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { tokenCount } from '@/components/modelPlaza/priceFigure'
import { useBoard } from '../board'
import { dollars } from '../desk'
import { fill, useCopy } from '../messages'

const props = defineProps<{ entry: StandardPricingCatalogItem; sold: number }>()
const emit = defineEmits<{ trace: [] }>()
const board = useBoard()
const copy = useCopy()
const money = (usd: number) => board.sign.value === '¥' ? board.price(usd) : ''
const rows = computed(() => {
  const card = props.entry.pricing, words = copy.value
  if (card.billing_mode === 'image') return card.image_price == null ? [] : [{ word: words.perImage, lead: true, yuan: money(card.image_price), usd: dollars(card.image_price) }]
  return ([
    [words.input, card.input_price, true], [words.output, card.output_price, true], [words.cacheRead, card.cache_read_price],
    [`${words.write} ${words.keep5m}`, card.cache_write_price], [`${words.write} ${words.keep1h}`, card.cache_write_1h_price], [`${words.write} ${words.keep12h}`, card.cache_write_12h_price],
    [words.imageInput, card.image_input_price || null], [words.imageOutput, card.image_output_price || null], [words.imageCache, card.image_cache_read_price],
    [`${words.priority} ${words.input}`, card.input_price_priority], [`${words.priority} ${words.output}`, card.output_price_priority],
    [`${words.priority} ${words.cacheRead}`, card.cache_read_price_priority], [`${words.priority} ${words.write}`, card.cache_write_price_priority],
  ] as Array<[string, number | null | undefined, boolean?]>).filter(([, value]) => value != null).map(([word, value, lead]) => ({ word, lead, yuan: money(value! * 1e6), usd: dollars(value! * 1e6) }))
})
const factors = computed(() => {
  const card = props.entry.pricing, words = copy.value, limit = card.long_context_input_threshold
  return [
    ...(limit ? [{ word: `${words.context} ${card.long_context_input_threshold_inclusive ? '≥' : '>'}${tokenCount(limit)}`, text: `${words.input} ×${card.long_context_input_multiplier ?? 1} · ${words.output} ×${card.long_context_output_multiplier ?? 1}` }] : []),
    ...([[words.factorFast, card.fast_multiplier], [words.factorFlex, card.flex_multiplier], [words.factorUltra, card.ultrafast_multiplier]] as Array<[string, number | null | undefined]>).filter(([, value]) => value != null).map(([word, value]) => ({ word, text: `×${value}` })),
    ...Object.entries(card.reasoning_effort_multipliers ?? {}).map(([level, value]) => ({ word: fill(words.effort, { level }), text: `×${value}` })),
  ]
})
</script>
