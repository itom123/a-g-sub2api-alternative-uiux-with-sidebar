<template>
  <!-- The facts of one payment in equal rooms under its state. -->
  <dl class="ag-rooms ag-figures pay-facts" data-pair :style="{ '--ag-rooms': columns, '--pay-lines': noted ? 3 : 2 }">
    <div v-for="(fact, index) in facts" :key="fact.key" :style="lastRoom(index, facts.length, columns)">
      <dt>{{ fact.label }}</dt>
      <dd :data-testid="fact.testid" :data-words="fact.words ? '' : undefined" :title="fact.title"><OrderNumber v-if="fact.key === 'number'" :value="fact.value" /><template v-else>{{ fact.value }}</template></dd>
      <!-- One note keeps a line in every room, so the figures stay level. -->
      <dd v-if="noted" class="ag-figure-note" :aria-hidden="fact.note ? undefined : 'true'">{{ fact.note || '\u00a0' }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import OrderNumber from './OrderNumber.vue'
import { lastRoom, roomColumns } from './rooms'

export interface PaymentFact {
  key: string
  label: string
  value: string
  note?: string
  /** Words or a code, not a figure: one step smaller, so an order number stays on its line. */
  words?: boolean
  title?: string
  testid?: string
}
const props = withDefaults(defineProps<{ facts: PaymentFact[]; max?: number }>(), { max: 4 })
const columns = computed(() => roomColumns(props.facts.length, props.max))
const noted = computed(() => props.facts.some(fact => fact.note))
</script>

<style scoped>
/* Names, figures and notes of a row share its lines (subgrid), however long each of them is. */
:root body .pay-facts > div:not(#ag) { display: grid; grid-template-rows: subgrid; grid-row: span var(--pay-lines); align-items: center; justify-items: center; row-gap: 4px; padding-block: 22px; }
:root body .pay-facts > div:has(> .ag-figure-note):not(#ag) { padding-block: 16px; }
:root body .pay-facts > div > dt:not(#ag) { align-self: end; }
:root body .pay-facts > div > .ag-figure-note:not(#ag) { align-self: start; text-wrap: balance; }
:root body .pay-facts dd[data-words]:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* Pairs on a phone; the odd one at the end takes its row, and keeps no line for a neighbour's note. */
@media (max-width: 767px) {
  .pay-facts > div:last-child:nth-child(odd) { grid-column: 1 / -1; }
  :root body .pay-facts > div:last-child:nth-child(odd):not(#ag) { grid-template-rows: none; grid-row: auto; }
  :root body .pay-facts > div:last-child:nth-child(odd) > .ag-figure-note[aria-hidden]:not(#ag) { display: none; }
}
</style>
