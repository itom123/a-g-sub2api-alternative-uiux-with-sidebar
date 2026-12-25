<template>
  <!-- D2. The record of every price (pack: R11, P19, J07, J08): what is charged, and where the number comes from. A stamp
       in ink is the catalogue, an open one a price set by hand, a dashed one a model without a card. -->
  <div ref="root" class="ins ins-record" :data-set="phase" data-testid="instrument-record">
    <div class="ins-record-tools">
      <div class="ag-segmented" role="group" :aria-label="copy.source"><button v-for="kind in KINDS" :key="kind" type="button" :aria-pressed="filter === kind" @click="filter = kind">{{ copy[kind] }} {{ count(kind) }}</button></div>
      <div class="ag-segmented" role="group" :aria-label="copy.currency"><button type="button" :aria-pressed="!yuan" @click="yuan = false">{{ copy.dollar }}</button><button type="button" :aria-pressed="yuan" :disabled="!currencyRate" @click="yuan = true">{{ copy.yuan }}</button></div>
    </div>
    <table>
      <thead><tr><th scope="col">{{ copy.model }}</th><th scope="col">{{ copy.input }}</th><th scope="col">{{ copy.output }}</th><template v-if="!phone"><th scope="col">{{ copy.cacheRead }}</th><th scope="col">{{ copy.cacheWrite }}</th></template><th scope="col">{{ copy.source }}</th></tr></thead>
      <tbody v-for="section in sections" :key="section.platform">
        <tr class="ins-density-provider"><th :colspan="phone ? 4 : 6" scope="rowgroup"><header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header></th></tr>
        <template v-for="(row, index) in section.rows" :key="row.item.key">
          <tr class="ins-record-row" :data-open="open === row.item.key || undefined" :style="{ '--i': index }">
            <th scope="row"><button type="button" :aria-expanded="open === row.item.key" @click="open = open === row.item.key ? null : row.item.key"><Icon name="chevronRight" size="xs" />{{ row.item.name }}</button></th>
            <td v-for="(price, column) in phone ? row.prices.slice(0, 2) : row.prices" :key="column"><GlitchValue :value="show(price)" /></td>
            <td><span class="ins-stamp" :data-kind="row.kind">{{ copy[row.kind] }}</span></td>
          </tr>
          <tr class="ins-record-more" :data-open="open === row.item.key || undefined"><td :colspan="phone ? 4 : 6"><div class="ins-pull" :data-open="open === row.item.key || undefined"><div class="ins-pull-clip" :inert="open !== row.item.key"><div v-if="opened.has(row.item.key)" class="ins-record-body">
            <p v-if="row.kind === 'noCard'" class="ins-detail-line"><i class="ins-lamp" data-state="warn" />{{ copy.noCardHint }}</p>
            <ModelDetail :item="row.item" />
            <div class="ag-floor"><RouterLink :to="{ path: '/admin/channels/pricing', query: { view: 'custom' } }" class="btn btn-secondary">{{ copy.maintain }}</RouterLink></div>
          </div></div></div></td></tr>
        </template>
      </tbody>
    </table>
    <p v-if="!sections.length" class="ins-undrawn">{{ copy.noMatch }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Channel } from '@/api/admin/channels'
import { usePhoneWidth } from '@/composables/usePhoneWidth'
import { currencyRate } from '@/utils/currency'
import { useBoard } from '../board'
import type { Instrument } from '../instruments'
import { useCopy } from '../messages'
import ModelDetail from '../parts/ModelDetail.vue'
import { useReveal } from '../reveal'

const KINDS = ['all', 'catalog', 'manual', 'noCard'] as const
const props = defineProps<{ channels: Channel[] }>()
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const phone = usePhoneWidth()
const filter = ref<typeof KINDS[number]>('all')
const yuan = ref(false)
const open = ref<string | null>(null)
/** A record that was opened once keeps its body, so that it can close as it opened. */
const opened = reactive(new Set<string>())
watch(open, key => { if (key) opened.add(key) })
const FIELDS = ['input_price', 'output_price', 'cache_read_price', 'cache_write_price', 'cache_write_1h_price', 'cache_write_12h_price', 'per_request_price'] as const
function source(item: Instrument): 'catalog' | 'manual' | 'noCard' {
  const cards = props.channels.filter(channel => channel.status === 'active').flatMap(channel => channel.model_pricing).filter(card => card.platform === item.platform && card.models.includes(item.name))
  return !cards.length ? 'noCard' : cards.some(card => FIELDS.some(field => card[field] != null) || card.intervals?.length) ? 'manual' : 'catalog'
}
const rows = computed(() => board.sections.value.map(section => ({ ...section, rows: section.items.filter(item => !item.served).map(item => {
  const { pricing } = item.offer
  return { item, kind: source(item), prices: [pricing.input_price, pricing.output_price, pricing.cache_read_price, pricing.cache_write_price] }
}) })))
const count = (kind: typeof KINDS[number]) => rows.value.reduce((sum, section) => sum + section.rows.filter(row => kind === 'all' || row.kind === kind).length, 0)
const sections = computed(() => rows.value.map(section => ({ ...section, rows: section.rows.filter(row => filter.value === 'all' || row.kind === filter.value) })).filter(section => section.rows.length))
const show = (price: number | null | undefined) => price == null ? '—' : yuan.value ? board.price(price * 1e6) : `$${Number((price * 1e6).toPrecision(4))}`
</script>
