<template>
  <!-- The lines of an order: its name at the left wall, its value at the right, one pitch. In two columns the lines pair
       up across one wall; a long text, and the odd line at the end, take both. -->
  <dl class="pay-ledger" :data-columns="columns">
    <div v-for="(line, index) in lines" :key="line.key" :data-wide="places[index].wide ? '' : undefined" :data-top="places[index].top ? '' : undefined" :data-long="line.long ? '' : undefined" :data-tone="line.tone">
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
/** Which lines take the whole row, so that no row has a hole, and which stand in the first row. */
const places = computed(() => {
  const { lines, columns } = props
  const wide = lines.map(line => columns === 1 || Boolean(line.long))
  for (let index = 0; index < lines.length; index++) {
    if (wide[index]) continue
    if (index + 1 < lines.length && !wide[index + 1]) index++
    else wide[index] = true
  }
  return lines.map((_, index) => ({ wide: wide[index], top: index === 0 || (index === 1 && !wide[0]) }))
})
</script>

<style scoped>
/* The wall between two columns is ink, like every wall; the lines between rows are soft. */
.pay-ledger { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: 1px; margin: 0; background: var(--ag-rule) !important; font-variant-numeric: tabular-nums; }
.pay-ledger > div { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 4px var(--ag-u); min-width: 0; min-height: 40px; padding: 8px calc(var(--ag-u) * 1.5); background: var(--ag-paper); }
.pay-ledger > div:not(:first-child)::before { content: ''; position: absolute; inset: 0 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
:root body .pay-ledger dt:not(#ag) { flex: none; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .pay-ledger dd:not(#ag) { min-width: 0; margin: 0; text-align: right; overflow-wrap: anywhere; }
:root body .pay-ledger dd[data-strong]:not(#ag) { font-weight: 700; }
/* A state stands level with its name, not on the baseline of larger words. */
.pay-ledger dd:has(> .badge) { display: flex; align-items: center; }
:root body .pay-ledger [data-tone='crit'] dd:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .pay-ledger [data-tone='warn'] dd:not(#ag) { color: var(--ag-warn-ink) !important; }
.pay-ledger > [data-long] { flex-direction: column; align-items: flex-start; }
:root body .pay-ledger > [data-long] > dd:not(#ag) { text-align: left; }
@media (min-width: 768px) {
  .pay-ledger[data-columns='2'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pay-ledger[data-columns='2'] > [data-wide] { grid-column: 1 / -1; }
  .pay-ledger[data-columns='2'] > [data-top]::before { content: none; }
}
@media (max-width: 767px) { .pay-ledger > div { padding-inline: var(--ag-u); } }
</style>
