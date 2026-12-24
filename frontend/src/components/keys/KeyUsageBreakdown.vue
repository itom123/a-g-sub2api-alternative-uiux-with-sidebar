<template>
  <!-- A row a record: its name at the left wall, its cost at the right, the counts centred between them; days and models have
       the same columns, so both tables stand on the same lines. Where a row does not fit, name and cost keep the first line
       and the counts are equal cells below it. -->
  <div class="breakdown" :class="{ 'table-layout': !longNumbers }" :style="{ '--name': nameLength, '--figures': columns.reduce((sum, item) => sum + item.room, 0) }">
    <table :aria-label="label">
      <thead>
        <tr>
          <th scope="col">{{ t(by === 'date' ? 'keyUsage.date' : 'keyUsage.model') }}</th>
          <th v-for="item in columns" :key="item.key" scope="col" :style="{ '--room': item.room }">{{ item.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row[by] || index">
          <th scope="row" :title="row[by]"><span class="breakdown-name">{{ row[by] || '—' }}</span></th>
          <td v-for="item in columns" :key="item.key" :style="{ '--figure': item.length }">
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
  /** Signs of its longest value: a column's figures end on one line under the middle of its head. */
  length: number
  /** Signs the column has room for: thirteen (1,234,567,890), so that days and models share their lines, or as many as it needs. */
  room: number
}

const props = defineProps<{ by: 'date' | 'model'; rows: Row[]; label?: string }>()
const { t } = useI18n()
// Keep the labeled layout if a 12-digit count would make the table wider than the page.
const longNumbers = computed(() => props.rows.some(row =>
  Object.values(row).some(value => typeof value === 'number' && value >= 100_000_000_000)
))
/** Signs of the longest name. A name longer than its column takes a second line, and then every row is as tall as that. */
const nameLength = computed(() => Math.max(0, ...props.rows.map(row => (row[props.by] || '').replace(/[^\x20-\x7e]/g, 'xx').length)))
const columns = computed<Column[]>(() => ([
  { key: 'requests', label: t('keyUsage.requests') },
  { key: 'input_tokens', label: t('keyUsage.inputTokens') },
  { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  { key: props.by === 'date' ? 'cache_write_tokens' : 'cache_creation_tokens', label: t('keyUsage.cacheWriteTokens') },
  { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') },
  { key: 'total_tokens', label: t('keyUsage.totalTokens') },
  { key: 'cost', label: t('keyUsage.cost') },
] satisfies Pick<Column, 'key' | 'label'>[]).map(column => {
  const length = Math.max(1, ...props.rows.map(row => reading(row, column.key).length))
  return { ...column, length, room: Math.max(column.key === 'requests' ? 9 : 13, length) }
}))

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
tbody tr { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--ag-space-04) var(--ag-space-05); padding: var(--ag-space-05); }
tbody tr + tr { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
tbody th { grid-row: 1; grid-column: 1 / 5; padding: 0; font-weight: 600; text-align: left; overflow-wrap: anywhere; }
td { display: block; grid-column: span 3; min-width: 0; padding: 0; }
td:last-child { grid-row: 1; grid-column: 5 / -1; justify-self: end; text-align: right; }
:root body td > span:not(#ag) { display: block; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body td:last-child > span:not(#ag) { display: none; }
td > strong { display: block; font-weight: 400; overflow-wrap: anywhere; }
/* A sum is never broken: a long one takes the space before it. */
td:last-child > strong { font-weight: 600; white-space: nowrap; }
@container (min-width: 40rem) { td:not(:last-child) { grid-column: span 2; } }
/* Where the columns fit, it is a list like every other: a head on the second paper, one line a record (48px), and the
   figures of a column on their own axis with one right edge. One name that needs a second line makes every row a row of two
   (64px): the lines of the longest name are counted from its signs, for no rule can ask a cell whether it wrapped. */
@container usage-table (min-width: 66rem) {
  table { display: table; table-layout: fixed; }
  tbody { display: table-row-group; }
  thead { position: static; width: auto; height: auto; overflow: visible; clip-path: none; }
  thead tr, tbody tr { display: table-row; }
  :root body th:not(#ag), :root body td:not(#ag) { display: table-cell; height: var(--ag-row-list); padding: var(--ag-space-03); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; vertical-align: middle; }
  :root body thead th:not(#ag) { height: var(--ag-band); background: var(--ag-paper-2) !important; font-weight: 600; }
  thead tr { border-bottom: 1px solid var(--ag-wall) !important; }
  :root body thead th:not(:first-child):not(#ag) { width: calc(var(--room) * 1ch + 2 * var(--ag-space-03)); }
  :root body tr > :first-child:not(#ag) { padding-inline-start: var(--ag-space-06); text-align: left; }
  :root body tbody th:not(#ag) { height: clamp(var(--ag-row-list), calc(((var(--name) + var(--figures)) * 1ch + 2 * var(--ag-space-06) + 14 * var(--ag-space-03) - 100cqi) * 99), var(--ag-row-list-tall)); }
  .breakdown-name { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  :root body thead th:last-child:not(:first-child):not(#ag) { width: calc(var(--room) * 1ch + var(--ag-space-03) + var(--ag-space-06)); }
  :root body tr > :last-child:not(#ag) { padding-inline-end: var(--ag-space-06); text-align: right; }
  :root body td > span:not(#ag) { display: none; }
  td > strong { display: inline-block; min-width: calc(var(--figure) * 1ch); font-size: inherit; line-height: inherit; text-align: right; }
}
</style>
