<template>
  <section class="card account-card min-w-0 overflow-hidden" data-testid="account-key-ranking">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">{{ t('accountInsights.keys.title') }}</h3>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span v-if="unavailable" role="status" class="text-xs">{{ t('accountInsights.common.dataUnavailable') }}</span>
        <button type="button" class="btn btn-secondary whitespace-nowrap px-2 py-1 text-xs" @click="emit('export-csv')">{{ t('accountInsights.csv.export') }}</button>
      </div>
    </div>
    <LoadingSpinner v-if="loading" class="mx-auto" />
    <div v-else-if="rows.length" class="overflow-visible">
      <div class="mb-3 xl:hidden">
        <CardSort :columns="sortOptions" :sort-key="sortKey" :sort-order="sortOrder" @sort="sortBy" />
      </div>
      <table class="ag-key-ranking block w-full xl:table xl:table-fixed text-xs">
        <colgroup class="hidden xl:table-column-group">
          <col v-for="column in columns" :key="column.key" :style="{ width: column.width }" />
        </colgroup>
        <thead class="hidden xl:table-header-group">
          <tr class="border-b border-gray-200 text-left text-gray-500 dark:border-dark-700 dark:text-gray-400">
            <th
              v-for="column in columns"
              :key="column.key"
              class="break-words px-2 py-2 font-medium"
              :class="column.numeric ? 'text-right tabular-nums' : 'text-left'"
              :aria-sort="column.sort === sortKey ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined"
            >
              <button
                v-if="column.sort"
                type="button"
                class="ag-key-sort"
                :class="column.numeric ? 'text-right' : 'text-left'"
                @click="emit('sort-change', column.sort)"
              >
                <span>{{ column.label }}</span>
                <Icon :name="column.sort !== sortKey ? 'sort' : sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'" size="xs" />
              </button>
              <span v-else>{{ column.label }}</span>
            </th>
          </tr>
        </thead>
        <tbody class="block xl:table-row-group">
          <tr v-for="row in rows" :key="row.apiKeyId" class="mb-3 block rounded-lg xl:table-row border border-gray-100 p-2 last:mb-0 dark:border-dark-700/70 xl:mb-0 xl:rounded-none xl:border-x-0 xl:border-b xl:border-t-0 xl:p-0" :class="selectedKeyId === row.apiKeyId ? 'bg-gray-50 dark:bg-dark-800/80' : ''">
            <td :data-label="t('accountInsights.keys.name')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 font-medium text-gray-900 before:min-w-0 before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:text-white dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words text-right xl:text-left">{{ row.keyName }}</span></td>
            <td :data-label="t('accountInsights.keys.status')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 before:min-w-0 before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words text-right xl:text-left">{{ row.status }}</span></td>
            <td :data-label="t('accountInsights.keys.rangeCost')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 text-right before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words">{{ money(row.selectedRangeCostUsd) }}</span></td>
            <td :data-label="t('accountInsights.keys.lifetimeCost')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 text-right before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words">{{ money(row.lifetimeCostUsd) }}</span></td>
            <td :data-label="t('accountInsights.keys.calls')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 text-right before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words">{{ row.requests ?? '—' }}</span></td>
            <td :data-label="t('accountInsights.keys.tokens')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 text-right before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words">{{ row.totalTokens ?? '—' }}</span></td>
            <td :data-label="t('accountInsights.keys.favouriteModel')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="min-w-0 break-words text-right xl:text-left">{{ row.favouriteModel || t('accountInsights.keys.noFavouriteModel') }}</span></td>
            <td :data-label="t('accountInsights.keys.lastUse')" class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 px-2 py-2 before:min-w-0 before:text-left before:font-medium before:text-gray-500 before:content-[attr(data-label)] dark:before:text-gray-400 xl:table-cell xl:before:content-none"><span class="break-words text-right xl:text-left">{{ row.lastUsedAt ? formatDate(row.lastUsedAt) : t('accountInsights.keys.neverUsed') }}</span></td>
            <td data-label="" class="flex min-w-0 justify-end px-2 py-2 xl:table-cell"><span v-if="row.deleted" class="text-xs">{{ t('accountInsights.keys.deleted') }}</span><button v-else type="button" class="btn btn-secondary whitespace-nowrap px-2 py-1 text-xs" @click="emit('select-key', row.apiKeyId)">{{ t('accountInsights.keys.openDetails') }}</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{{ t('accountInsights.keys.noKeys') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import CardSort from '@/components/common/CardSort.vue'
import type { KeySort } from './keyRanking'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { cnyNumber } from '@/utils/currency'
import type { DashboardKeyUsageRow } from './types'

withDefaults(defineProps<{
  rows: DashboardKeyUsageRow[]
  loading: boolean
  selectedKeyId: number | null
  unavailable?: boolean
  sortKey?: KeySort
  sortOrder?: 'asc' | 'desc'
}>(), { sortKey: 'cost', sortOrder: 'desc' })
const emit = defineEmits<{ 'select-key': [apiKeyId: number]; 'sort-change': [key: KeySort]; 'export-csv': [] }>()
const { t } = useI18n()
const columns = computed(() => [
  { key: 'name', label: t('accountInsights.keys.name'), width: '14%' },
  { key: 'status', label: t('accountInsights.keys.status'), width: '9%' },
  { key: 'cost', label: t('accountInsights.keys.rangeCost'), width: '11%', numeric: true, sort: 'cost' as const },
  { key: 'lifetime', label: t('accountInsights.keys.lifetimeCost'), width: '11%', numeric: true },
  { key: 'calls', label: t('accountInsights.keys.calls'), width: '9%', numeric: true, sort: 'calls' as const },
  { key: 'tokens', label: t('accountInsights.keys.tokens'), width: '9%', numeric: true, sort: 'tokens' as const },
  { key: 'model', label: t('accountInsights.keys.favouriteModel'), width: '13%', sort: 'favouriteModel' as const },
  { key: 'last', label: t('accountInsights.keys.lastUse'), width: '11%', sort: 'lastUsedAt' as const },
  // Wide enough for the one-line action label in both languages from the 1280px table layout up.
  { key: 'open', label: '', width: '13%' },
])
const sortOptions = computed(() => columns.value.flatMap(column =>
  column.sort ? [{ key: column.sort, label: column.label }] : []
))
function sortBy(value: string) {
  const option = sortOptions.value.find(column => value === column.key)
  if (option) emit('sort-change', option.key)
}
const money = (value: number | null) => value === null ? '—' : `¥${cnyNumber(value)}`
const formatDate = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
</script>
<style scoped>
th.text-right, th.text-right > button { text-align: right; }
.ag-key-sort {
  display: flex;
  width: 100%;
  min-height: var(--ag-control-sm);
  align-items: center;
  gap: var(--ag-g-4);
  text-wrap: balance;
}
.ag-key-sort svg { flex: none; }
.ag-key-sort.text-right { flex-direction: row-reverse; }
.ag-key-sort:hover > span, th[aria-sort] button > span { text-decoration: underline; text-underline-offset: 3px; }
@media (min-width: 1280px) {
  .ag-key-ranking :is(td, th) { padding-inline: clamp(4px, 1.5vw - 15px, 15px); }
  .ag-key-ranking :is(td, th):first-child { padding-inline-start: 0; }
  .ag-key-ranking td:last-child { padding-inline: 0; text-align: right; }
}
/* Below the table breakpoint each key is a ruled block across the card's full width, not a box inside the card. */
@media (max-width: 1279px) {
  tbody > tr { margin: 0 !important; padding: 15px 0 !important; border-width: 1px 0 0 !important; border-radius: 0 !important; }
  tbody > tr:first-child { padding-top: 0 !important; border-top-width: 0 !important; }
  tbody > tr > td { padding-left: 0 !important; padding-right: 0 !important; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  tbody > tr > td::before { text-align: left; }
}
</style>
