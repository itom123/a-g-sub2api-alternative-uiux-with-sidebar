<template>
  <!-- One price of a column. Every price of the column takes the same width and has its decimal point at the same place,
       whatever its digits, so the column can be centred or flush right and still reads down the point. No price is one
       dash in the middle of that width. -->
  <span v-if="value" class="price-figure" :style="{ '--price-lead': room.lead, '--price-tail': room.tail }">{{ value }}</span>
  <span v-else class="price-figure" data-missing :style="{ '--price-width': extent.lead + extent.tail || 1 }" :title="missing"><span aria-hidden="true">—</span><span class="sr-only">{{ missing }}</span></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { priceRoom, type PriceExtent } from './priceFigure'

const props = withDefaults(defineProps<{
  /** The formatted price; empty when there is none. */
  value: string
  /** What the whole column needs (`priceExtent`). */
  extent?: PriceExtent
  /** What a dash means here, for readers who do not see it. */
  missing?: string
}>(), { extent: () => ({ lead: 0, tail: 0 }), missing: '' })
const room = computed(() => priceRoom(props.value, props.extent))
</script>

<style scoped>
/* The face is monospaced: one character is one `ch`. */
:root body .price-figure:not(#ag) { display: inline-block; padding-inline: calc(var(--price-lead, 0) * 1ch) calc(var(--price-tail, 0) * 1ch); font-variant-numeric: tabular-nums; white-space: nowrap; }
:root body .price-figure[data-missing]:not(#ag) { width: calc(var(--price-width) * 1ch); padding: 0; text-align: center; }
</style>
