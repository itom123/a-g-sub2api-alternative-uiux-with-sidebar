<template>
  <section class="account-ranking min-w-0" data-testid="account-key-ranking">
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <div v-else-if="rows.length" class="ag-rooms" style="--ag-rooms: 1">
      <div class="xl:hidden">
        <CardSort :columns="sortOptions" :sort-key="sortKey" :sort-order="sortOrder" @sort="sortBy" />
      </div>
      <!-- Below 1280px a key is two lines: its name and spend, and under the name the figure the list is sorted by. -->
      <table class="ag-key-ranking ag-module-table" :data-sort="sortKey">
        <colgroup>
          <col v-for="column in columns" :key="column.key" :style="{ width: column.width }" />
        </colgroup>
        <thead>
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              :aria-sort="column.sort === sortKey ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined"
            >
              <button
                v-if="column.sort"
                type="button"
                class="ag-key-sort"
                @click="emit('sort-change', column.sort)"
              >
                <span>{{ column.label }}</span>
                <Icon :name="column.sort !== sortKey ? 'sort' : sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'" size="xs" />
              </button>
              <span v-else>{{ column.label }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.apiKeyId" :data-selected="selectedKeyId === row.apiKeyId || undefined">
            <td :data-label="t('accountInsights.keys.name')"><span class="account-key-cell"><span class="account-key-name" :title="row.keyName">{{ row.keyName }}</span><span v-if="row.deleted" class="badge badge-gray" :title="t('accountInsights.keys.deleted')">{{ t('usage.errors.keyDeleted') }}</span><span v-else-if="row.status !== 'active'" class="badge" :class="row.status === 'inactive' ? 'badge-gray' : 'badge-warning'">{{ statusWord(row.status) }}</span></span></td>
            <td :data-label="t('accountInsights.keys.rangeCost')"><span class="min-w-0 break-words">{{ money(row.selectedRangeCostUsd) }}</span></td>
            <td :data-label="t('accountInsights.keys.lifetimeCost')"><span class="min-w-0 break-words">{{ money(row.lifetimeCostUsd) }}</span></td>
            <td :data-label="t('accountInsights.keys.calls')"><span class="min-w-0 break-words">{{ count(row.requests) }}</span></td>
            <td :data-label="t('accountInsights.keys.tokens')"><span class="min-w-0 break-words">{{ count(row.totalTokens) }}</span></td>
            <td :data-label="t('accountInsights.keys.lastUse')"><time v-if="row.lastUsedAt" class="account-key-when" :datetime="row.lastUsedAt"><span>{{ formatDateOnly(row.lastUsedAt) }}</span> <span>{{ hour(row.lastUsedAt) }}</span></time><span v-else>{{ t('accountInsights.keys.neverUsed') }}</span></td>
            <td data-label=""><button v-if="!row.deleted" type="button" class="ag-row-action" :title="t('accountInsights.keys.openDetails')" :aria-label="`${t('accountInsights.keys.openDetails')} · ${row.keyName}`" @click="emit('select-key', row.apiKeyId)"><Icon name="chevronRight" size="sm" aria-hidden="true" /></button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="ag-room-state"><EmptyState shape="rows" compact :title="t('accountInsights.keys.noKeys')" /></div>
    <footer class="account-panel-close">
      <p class="account-caption">
        <span v-if="unavailable" role="status">{{ t('accountInsights.common.dataUnavailable') }} · </span>
        <template v-else-if="totalKeys != null">
          <span data-testid="active-keys">{{ activeKeys }}</span> {{ t('accountInsights.stats.activeKeys') }} · <span data-testid="total-keys">{{ totalKeys }}</span> {{ t('accountInsights.stats.totalKeys') }} ·
        </template>
        <button type="button" class="account-export" @click="emit('export-csv')">{{ t('accountInsights.csv.export') }}</button>
      </p>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import CardSort from '@/components/common/CardSort.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { KeySort } from './keyRanking'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { cnyNumber, groupReading } from '@/utils/currency'
import { formatDate, formatDateOnly } from '@/utils/format'
import type { DashboardKeyUsageRow } from './types'

withDefaults(defineProps<{
  rows: DashboardKeyUsageRow[]
  loading: boolean
  selectedKeyId: number | null
  unavailable?: boolean
  /** The account's own counts; the rows only cover the selected range. */
  activeKeys?: number | null
  totalKeys?: number | null
  sortKey?: KeySort
  sortOrder?: 'asc' | 'desc'
}>(), { activeKeys: null, totalKeys: null, sortKey: 'cost', sortOrder: 'desc' })
const emit = defineEmits<{ 'select-key': [apiKeyId: number]; 'sort-change': [key: KeySort]; 'export-csv': [] }>()
const { t } = useI18n()
/** Eight modules of the frame: two for the name, one for each figure, one for the way in. */
const columns = computed(() => [
  { key: 'name', label: t('accountInsights.keys.name'), width: '25%' },
  { key: 'cost', label: t('accountInsights.keys.rangeCost'), width: '12.5%', sort: 'cost' as const },
  { key: 'lifetime', label: t('accountInsights.keys.lifetimeCost'), width: '12.5%' },
  { key: 'calls', label: t('accountInsights.keys.calls'), width: '12.5%', sort: 'calls' as const },
  { key: 'tokens', label: t('accountInsights.keys.tokens'), width: '12.5%', sort: 'tokens' as const },
  { key: 'last', label: t('accountInsights.keys.lastUse'), width: '12.5%', sort: 'lastUsedAt' as const },
  { key: 'open', label: '', width: '12.5%' },
])
const sortOptions = computed(() => columns.value.flatMap(column =>
  column.sort ? [{ key: column.sort, label: column.label }] : []
))
function sortBy(value: string) {
  const option = sortOptions.value.find(column => value === column.key)
  if (option) emit('sort-change', option.key)
}
const money = (value: number | null) => value === null ? '—' : `¥${groupReading(cnyNumber(value))}`
const count = (value: number | null) => value === null ? '—' : value.toLocaleString()
const hour = (value: string) => formatDate(value, { hour: '2-digit', minute: '2-digit', hour12: false })
const statusWord = (status: string) => ['inactive', 'quota_exhausted', 'expired'].includes(status) ? t(`keys.status.${status}`) : status
</script>
<style scoped>
/* A name keeps to one line, whole in its hint; the day and the hour part between them where the column is short. */
.account-key-cell { display: flex; align-items: center; gap: 12px; min-width: 0; }
.account-key-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.account-key-cell > .badge { flex: none; }
:root body .account-key-when > span:not(#ag) { display: inline-block; line-height: 20px; white-space: nowrap; }
:root body td > .account-key-when:not(#ag) { display: block; line-height: 20px; }
/* The table ends on its own line; a state has none, so the foot brings its wall. */
.ag-room-state + .account-panel-close { box-sizing: content-box; border-top: 1px solid var(--ag-rule); }
.ag-key-sort { min-height: var(--ag-control-sm); }
.ag-key-sort:hover > span, th[aria-sort] button > span { text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 1279px) {
  :root body .ag-key-ranking:is([data-sort='tokens'], [data-sort='lastUsedAt']) tbody td:nth-child(4):not(#ag):not(#ag) { display: none; }
  :root body .ag-key-ranking[data-sort='tokens'] tbody td:nth-child(5):not(#ag):not(#ag), :root body .ag-key-ranking[data-sort='lastUsedAt'] tbody td:nth-child(6):not(#ag):not(#ag) { display: block; grid-row: 2; grid-column: 1; text-align: left; }
  :is(.ag-key-ranking[data-sort='tokens'] tbody td:nth-child(5), .ag-key-ranking[data-sort='lastUsedAt'] tbody td:nth-child(6))::before { content: attr(data-label) ' '; }
  :root body td > .account-key-when:not(#ag):not(#ag) { display: inline; }
}
</style>
