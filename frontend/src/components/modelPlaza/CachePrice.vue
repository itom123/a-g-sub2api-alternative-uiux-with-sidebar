<template>
  <!-- What a cached token costs. To read: in the cell, a line for each context tier, level with the tiers of the input column.
       To write: in a panel that hangs from it, a line for each tier and a column for each time the cache can be kept. -->
  <component :is="kept.length ? 'details' : 'div'" class="cache-price" :class="{ 'pricing-cache-details': kept.length }" :name="kept.length ? 'price-writes' : undefined">
    <component :is="kept.length ? 'summary' : 'div'" class="pricing-cache-summary" :title="kept.length ? t('catalog.writes') : undefined">
      <template v-if="kept.length || reads.some(Boolean)"><span class="sr-only">{{ t('modelPlaza.table.cacheRead') }}</span>{{ ' ' }}</template>
      <!-- Nothing to read, only to write: both are said. -->
      <template v-if="kept.length && !reads.some(Boolean)"><PriceFigure value="" :missing="missing" />{{ ' ' }}<span class="cache-writes-only">{{ t('modelPlaza.table.cacheWrite') }}</span></template>
      <template v-else-if="reads.length > 1"><span v-for="(read, index) in reads" :key="index" class="cache-tier leading-5"><PriceFigure :value="read" :extent="extent" :missing="missing" /></span></template>
      <PriceFigure v-else :value="reads[0] ?? ''" :extent="extent" :missing="missing" />
    </component>
    <div v-if="kept.length" class="price-writes" role="table" :aria-label="t('catalog.writes')" :style="{ '--price-writes': kept.length + (tiered ? 1 : 0) }">
      <div role="row"><span v-if="tiered" role="columnheader" /><span v-for="column in kept" :key="column.key" role="columnheader">{{ column.label }}</span></div>
      <div v-for="(row, index) in writes" :key="index" role="row">
        <span v-if="tiered" class="price-writes-tier" role="rowheader" :title="hint">{{ row.tier }}</span>
        <span v-for="column in kept" :key="column.key" role="cell" :data-kept="column.key"><PriceFigure :value="row[column.key]" :extent="column.extent" :missing="missing" /></span>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PriceFigure from './PriceFigure.vue'
import { priceExtent, type PriceExtent, type WriteRow } from './priceFigure'

const props = defineProps<{
  /** One price, or one for each context tier; empty where there is none. */
  reads: string[]
  /** What the whole column of read prices needs. */
  extent: PriceExtent
  writes: WriteRow[]
  /** How the tiers are counted. */
  hint?: string
  /** What a dash means here. */
  missing: string
}>()
const { t } = useI18n()

const tiered = computed(() => props.writes.some(row => row.tier))
/** Only the columns that hold a price; none at all, and nothing hangs from the cell. */
const kept = computed(() => ([
  { key: 'write', label: t('modelPlaza.table.cacheWrite') },
  { key: 'write1h', label: t('catalog.write1h') },
  { key: 'write12h', label: t('catalog.write12h') },
] as const).filter(column => props.writes.some(row => row[column.key]))
  .map(column => ({ ...column, extent: priceExtent(props.writes.map(row => row[column.key])) })))
</script>

<style scoped>
.cache-price { display: inline-block; }
.cache-tier { display: block; }
/* The writes hang from the read price like any other hint, pressed open, so no row changes its height. The soft underline
   says that something hangs there, as it does under a model's name. */
:root body .pricing-cache-details:not(#ag) { position: relative; display: inline-block; }
:root body .pricing-cache-details > summary:not(#ag):not(#ag) { position: relative; display: inline-block; min-height: 0; padding: 0; cursor: pointer; font-size: inherit; font-weight: inherit; line-height: var(--ag-lead-body); list-style: none; }
:root body .pricing-cache-details > summary:not(#ag):not(#ag)::before { content: none; }
:root body .pricing-cache-details > summary::after { content: ''; position: absolute; inset: calc(-1 * var(--ag-space-04)) calc(-1 * var(--ag-space-05)); }
:root body .pricing-cache-details > summary :is(.cache-writes-only, :deep(.price-figure:not([data-missing]))):not(#ag) { text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 32%, transparent); text-underline-offset: 4px; }
:root body .pricing-cache-details:is([open], :hover) > summary :is(.cache-writes-only, :deep(.price-figure:not([data-missing]))):not(#ag) { text-decoration-color: currentColor; }
:root body .price-writes:not(#ag) { position: absolute; z-index: 20; top: calc(100% + var(--ag-space-03)); right: calc(-1 * var(--ag-space-05)); display: grid; grid-template-columns: repeat(var(--price-writes), auto); gap: 0 var(--ag-space-05); box-sizing: border-box; width: max-content; max-width: calc(100vw - var(--ag-size-xl)); padding: var(--ag-space-04) var(--ag-space-05); border: var(--ag-line) solid var(--ag-paper) !important; outline: var(--ag-line) solid var(--ag-ink); background: var(--ag-ink) !important; color: var(--ag-paper) !important; font-size: var(--ag-type-caption); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; font-variant-numeric: tabular-nums; }
.price-writes > [role='row'] { display: contents; }
.price-writes [role='columnheader'], .price-writes .price-writes-tier { font-weight: 400; white-space: nowrap; }
.price-writes .price-writes-tier { text-align: left; }
/* In the middle of the page the panel hangs on its price's own axis. */
:root body .pricing-with-reference .price-writes:not(#ag) { right: 50%; transform: translateX(50%); }
:root body .pricing-with-reference td:last-child .price-writes:not(#ag) { right: calc(-1 * var(--ag-space-05)); transform: none; }
@container price-list (max-width: 55.99rem) {
  :root body .price-writes:not(#ag), :root body .pricing-with-reference .price-writes:not(#ag) { right: calc(-1 * var(--ag-space-05)); transform: none; }
  /* The input column has the tier's name over each price; the line is left empty here, so the prices stay level. */
  .cache-tier::before { content: '\00a0'; display: block; }
  .cache-tier + .cache-tier { margin-top: var(--ag-space-02); }
  :root body .cache-price :deep(.price-figure:not([data-missing])):not(#ag) { padding-inline: 0; }
}
</style>
