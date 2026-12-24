<template>
  <!-- A row a record: its name at the left wall, its cost at the right, the counts centred between them; days and models have
       the same columns, so both tables stand on the same lines. Where a row does not fit, name and cost keep the first line
       and the counts are equal cells below it. -->
  <div class="breakdown" :class="{ 'table-layout': !longNumbers }">
    <table :aria-label="label">
      <thead>
        <tr>
          <th scope="col">{{ t(by === 'date' ? 'keyUsage.date' : 'keyUsage.model') }}</th>
          <th v-for="item in columns" :key="item.key" scope="col">{{ item.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row[by] || index">
          <th scope="row" :title="row[by]">{{ row[by] || '—' }}</th>
          <td v-for="item in columns" :key="item.key">
            <span aria-hidden="true">{{ item.label }}</span>
            <strong>{{ reading(row, item.key) }}</strong>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCny } from '@/utils/currency'

interface Readings {
  requests?: number
  input_tokens?: number
  output_tokens?: number
  cache_read_tokens?: number
  cache_write_tokens?: number
  cache_creation_tokens?: number
  total_tokens?: number
  cost?: number
}
interface Row extends Readings {
  model?: string
  date?: string
  actual_cost?: number | null
}
interface Column {
  key: keyof Readings
  label: string
}

const props = defineProps<{ by: 'date' | 'model'; rows: Row[]; label?: string }>()
const { t } = useI18n()
// Keep the labeled layout if a 12-digit count would make the table wider than the page.
const longNumbers = computed(() => props.rows.some(row =>
  Object.values(row).some(value => typeof value === 'number' && value >= 100_000_000_000)
))
const columns = computed<Column[]>(() => [
  { key: 'requests', label: t('keyUsage.requests') },
  { key: 'input_tokens', label: t('keyUsage.inputTokens') },
  { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  { key: props.by === 'date' ? 'cache_write_tokens' : 'cache_creation_tokens', label: t('keyUsage.cacheWriteTokens') },
  { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') },
  { key: 'total_tokens', label: t('keyUsage.totalTokens') },
  { key: 'cost', label: t('keyUsage.cost') },
])

function reading(row: Row, key: keyof Readings) {
  if (key === 'cost') {
    const cost = row.actual_cost ?? row.cost
    return cost != null && cost >= 0 ? formatCny(cost) : '—'
  }
  return row[key]?.toLocaleString() ?? '—'
}
</script>

<style scoped>
.breakdown { container-type: inline-size; background: var(--ag-paper); font-variant-numeric: tabular-nums; }
.table-layout { container-name: usage-table; }
table, tbody { display: block; width: 100%; border-collapse: collapse; }
thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
tbody tr { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px var(--ag-u); padding: var(--ag-u); }
tbody tr + tr { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
tbody th { grid-row: 1; grid-column: 1 / 5; padding: 0; font-weight: 600; text-align: left; overflow-wrap: anywhere; }
td { display: block; grid-column: span 3; min-width: 0; padding: 0; }
td:last-child { grid-row: 1; grid-column: 5 / -1; text-align: right; }
:root body td > span:not(#ag) { display: block; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body td:last-child > span:not(#ag) { display: none; }
td > strong { display: block; font-weight: 400; overflow-wrap: anywhere; }
td:last-child > strong { font-weight: 700; }
@container (min-width: 40rem) { td:not(:last-child) { grid-column: span 2; } }
@container usage-table (min-width: 62rem) {
  table { display: table; table-layout: fixed; }
  tbody { display: table-row-group; }
  thead { position: static; width: auto; height: auto; overflow: visible; clip-path: none; }
  thead tr, tbody tr { display: table-row; }
  :root body th:not(#ag), :root body td:not(#ag) { display: table-cell; height: 64px; padding: 8px 4px; font-size: var(--ag-type-caption); line-height: 20px; text-align: center; vertical-align: middle; }
  :root body thead th:not(#ag) { height: var(--ag-band); font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
  thead tr { border-bottom: 1px solid var(--ag-rule) !important; }
  :root body tr > :first-child:not(#ag) { width: 22%; padding-inline-start: calc(var(--ag-u) * 1.5); text-align: left; }
  :root body tbody th:not(#ag) { overflow: hidden; font-size: var(--ag-type-body); line-height: 24px; text-overflow: ellipsis; white-space: nowrap; }
  :root body tr > :last-child:not(#ag) { padding-inline-end: calc(var(--ag-u) * 1.5); text-align: right; }
  :root body td > span:not(#ag) { display: none; }
  td > strong { font-size: inherit; line-height: inherit; }
}
</style>
