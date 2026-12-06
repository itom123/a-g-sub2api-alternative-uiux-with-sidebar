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
      <table class="block w-full xl:table xl:table-fixed text-xs">
        <colgroup class="hidden xl:table-column-group">
          <col v-for="column in columns" :key="column.key" :style="{ width: column.width }" />
        </colgroup>
        <thead class="hidden xl:table-header-group">
          <tr class="border-b border-gray-200 text-left text-gray-500 dark:border-dark-700 dark:text-gray-400">
            <th v-for="column in columns" :key="column.key" class="break-words px-2 py-2 font-medium" :class="column.numeric ? 'text-right tabular-nums' : 'text-left'">
              <button v-if="column.sort" type="button" class="w-full break-words hover:text-gray-900 dark:hover:text-white" :class="column.numeric ? 'text-right' : 'text-left'" @click="emit('sort-change', column.sort)">{{ column.label }}</button>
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
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { cnyNumber } from '@/utils/currency'
import type { DashboardKeyUsageRow } from './types'

defineProps<{ rows: DashboardKeyUsageRow[]; loading: boolean; selectedKeyId: number | null; unavailable?: boolean }>()
const emit = defineEmits<{ 'select-key': [apiKeyId: number]; 'sort-change': [key: 'cost' | 'calls' | 'tokens' | 'favouriteModel' | 'lastUsedAt']; 'export-csv': [] }>()
const { t } = useI18n()
const columns = [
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
]
const money = (value: number | null) => value === null ? '—' : `¥${cnyNumber(value)}`
const formatDate = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
</script>
<style scoped>
th.text-right, th.text-right > button { text-align: right; }
/* Below the table breakpoint each key is a ruled block across the card's full width, not a box inside the card. */
@media (max-width: 1279px) {
  tbody > tr { margin: 0 !important; padding: 15px 0 !important; border-width: 1px 0 0 !important; border-radius: 0 !important; }
  tbody > tr:first-child { padding-top: 0 !important; border-top-width: 0 !important; }
  tbody > tr > td { padding-left: 0 !important; padding-right: 0 !important; }
}
</style>
