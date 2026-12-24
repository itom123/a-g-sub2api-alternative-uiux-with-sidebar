<template>
  <!-- The lines of an order: its name at the left wall, its value at the right, one pitch. In two columns the lines pair
       up across one wall; a long text, and the odd line at the end, take both. -->
  <dl class="pay-ledger" :data-columns="columns">
    <div v-for="(line, index) in lines" :key="line.key" :data-wide="wide[index] ? '' : undefined" :data-long="line.long ? '' : undefined" :data-tone="line.tone">
      <dt>{{ line.label }}</dt>
      <dd :data-testid="line.testid" :data-strong="line.strong ? '' : undefined" :title="line.title"><OrderStatusBadge v-if="line.status" :status="line.status" /><OrderNumber v-else-if="line.key === 'number' && line.value" :value="line.value" /><template v-else>{{ line.value || '—' }}</template></dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { OrderStatus } from '@/types/payment'
import OrderNumber from './OrderNumber.vue'
import OrderStatusBadge from './OrderStatusBadge.vue'

export interface LedgerLine {
  key: string
  label: string
  value?: string
  status?: OrderStatus
  strong?: boolean
  /** A sentence someone wrote: it takes the row and reads from the left under its name. */
  long?: boolean
  tone?: 'warn' | 'crit'
  title?: string
  testid?: string
}
const props = withDefaults(defineProps<{ lines: LedgerLine[]; columns?: 1 | 2 }>(), { columns: 1 })
/** Which lines take the whole row, so that no row has a hole. */
const wide = computed(() => {
  const { lines, columns } = props
  const whole = lines.map(line => columns === 1 || Boolean(line.long))
  for (let index = 0; index < lines.length; index++) {
    if (whole[index]) continue
    if (index + 1 < lines.length && !whole[index + 1]) index++
    else whole[index] = true
  }
  return whole
})
</script>

<style scoped>
/* The walls between lines and columns are the rooms' own: 1px apart on soft ground, so the pitch is one, also where two
   ledgers stand one over the other. */
.pay-ledger { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-wall); margin: 0; background: var(--ag-wall) !important; font-variant-numeric: tabular-nums; }
.pay-ledger > div { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-02) var(--ag-space-05); min-width: 0; min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-pad-room); background: var(--ag-paper); }
:root body .pay-ledger dt:not(#ag) { flex: none; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .pay-ledger dd:not(#ag) { min-width: 0; margin: 0; text-align: right; overflow-wrap: anywhere; }
:root body .pay-ledger dd[data-strong]:not(#ag) { font-weight: 600; }
/* A state speaks the size of the values beside it, as in a table, and stands level with its name. */
.pay-ledger dd:has(> .badge) { display: flex; align-items: center; }
:root body .pay-ledger dd > .badge:not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
/* Under a title the lines begin with a line, like every list. */
.ag-form-bare > .pay-ledger { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .pay-ledger [data-tone='crit'] dd:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .pay-ledger [data-tone='warn'] dd:not(#ag) { color: var(--ag-warn-ink) !important; }
.pay-ledger > [data-long] { flex-direction: column; align-items: flex-start; }
:root body .pay-ledger > [data-long] > dd:not(#ag) { text-align: left; }
@media (min-width: 768px) {
  .pay-ledger[data-columns='2'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pay-ledger[data-columns='2'] > [data-wide] { grid-column: 1 / -1; }
}
</style>
