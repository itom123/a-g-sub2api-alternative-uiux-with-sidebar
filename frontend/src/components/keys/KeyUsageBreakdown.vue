<template>
  <div class="breakdown" :class="{ 'table-layout': !longNumbers }">
    <table :aria-labelledby="by === 'date' ? 'lookup-daily' : 'lookup-models'">
      <thead>
        <tr>
          <th scope="col">{{ t(by === 'date' ? 'keyUsage.date' : 'keyUsage.model') }}</th>
          <th v-for="item in columns" :key="item.key" scope="col">{{ item.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row[by] || index">
          <th scope="row">{{ row[by] || '—' }}</th>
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

const props = defineProps<{ by: 'date' | 'model'; rows: Row[] }>()
const { t } = useI18n()
// Keep the labeled layout if a 12-digit count would make the table wider than the page.
const longNumbers = computed(() => props.rows.some(row =>
  Object.values(row).some(value => typeof value === 'number' && value >= 100_000_000_000)
))
const columns = computed(() => {
  const items: Column[] = [
    { key: 'requests', label: t('keyUsage.requests') },
    { key: 'input_tokens', label: t('keyUsage.inputTokens') },
    { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  ]
  const cacheRead: Column = { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') }
  if (props.by === 'date') {
    items.push(cacheRead, { key: 'cache_write_tokens', label: t('keyUsage.cacheWriteTokens') })
  } else {
    items.push({ key: 'cache_creation_tokens', label: t('keyUsage.cacheCreationTokens') },
      cacheRead, { key: 'total_tokens', label: t('keyUsage.totalTokens') })
  }
  items.push({ key: 'cost', label: t('keyUsage.cost') })
  return items
})

function reading(row: Row, key: keyof Readings) {
  if (key === 'cost') {
    const cost = row.actual_cost ?? row.cost
    return cost != null && cost >= 0 ? formatCny(cost) : '—'
  }
  return row[key]?.toLocaleString() ?? '—'
}
</script>

<style scoped>
.breakdown { container-type: inline-size; overflow: auto; }
.table-layout { container-name: usage-table; }
table { width: 100%; border-collapse: collapse; }
tr { border-top: var(--line); }
th, td { padding: var(--ag-g-12) var(--ag-g-7); text-align: right; }
thead th, td span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-weight: 500; }
th:first-child { text-align: left; overflow-wrap: anywhere; min-width: 8rem; }
td strong { white-space: nowrap; font-weight: 500; }
td:last-child strong { font-weight: 700; }
table, tbody { display: block; }
thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
tr { display: flex; flex-wrap: wrap; gap: var(--ag-g-9) var(--ag-g-12); padding: var(--ag-g-15) 0; }
tbody th { flex-basis: 100%; padding: 0; }
td { display: grid; flex: 1 0 8rem; padding: 0; text-align: left; }
td span { display: block; }

@container usage-table (min-width: 62rem) {
  table { display: table; }
  thead { position: static; width: auto; height: auto; overflow: visible; clip-path: none; }
  tbody { display: table-row-group; }
  tr { display: table-row; }
  td, tbody th { display: table-cell; padding: var(--ag-g-12) var(--ag-g-7); }
  td { text-align: right; }
  td span { display: none; }
}
</style>
