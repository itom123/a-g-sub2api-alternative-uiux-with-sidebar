<template>
  <!-- One key, day by day and model by model. It opens under the ranking and closes from its own title card. -->
  <section class="ag-section" data-testid="account-key-drilldown" :aria-label="t('accountInsights.drilldown.title')">
    <header class="ag-title-card">
      <div class="ag-title-side" />
      <h3 class="account-key-title" :title="keyInfo?.name">{{ keyInfo ? keyInfo.name : t('accountInsights.drilldown.title') }}</h3>
      <div class="ag-title-side"><button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('accountInsights.common.close') }}</button></div>
    </header>
    <!-- What the ranking has no room for below 1280px. -->
    <dl v-if="row" class="ag-rooms ag-figures account-key-facts" data-pair data-words style="--ag-rooms: 3" data-testid="key-facts">
      <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
    </dl>
    <div class="ag-rooms" style="--ag-rooms: 1" data-testid="key-drilldown-panels">
      <SetSection v-for="part in parts" :key="part.id" bare :level="4" :title="part.title" :data-testid="part.id">
        <div v-if="part.loading" class="ag-room-state"><LoadingSpinner /></div>
        <div v-else-if="part.failed" class="ag-room-state"><EmptyState role="alert" compact retry :title="t('accountInsights.drilldown.unavailable')" @retry="emit('retry')" /></div>
        <NumberTable v-else-if="part.rows.length" :columns="part.columns" :rows="part.rows" />
        <div v-else class="ag-room-state"><EmptyState compact :title="part.empty" /></div>
      </SetSection>
    </div>
  </section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { Column } from '@/components/common/types'
import NumberTable from '../NumberTable.vue'
import { cnyNumber, groupReading } from '@/utils/currency'
import type { ModelStat } from '@/types'
import type { DashboardKeyInfo, DashboardKeyUsageRow } from './types'
import { formatDateTimeToMinute } from '@/utils/format'
import type { ApiKeyDailyUsageResponse } from '@/api/usage'

const props = withDefaults(defineProps<{
  keyInfo: DashboardKeyInfo | null
  /** The key's own line of the ranking. */
  row?: DashboardKeyUsageRow | null
  daily: ApiKeyDailyUsageResponse | null
  models: ModelStat[]
  loading: boolean
  dailyLoading?: boolean
  modelsLoading?: boolean
  dailyError?: boolean
  modelsError?: boolean
}>(), {
  row: null,
  dailyLoading: false,
  modelsLoading: false,
  dailyError: false,
  modelsError: false,
})
const emit = defineEmits<{ close: []; retry: [] }>()
const { t } = useI18n()
const dailyLoadingState = computed(() => props.loading || props.dailyLoading)
const modelsLoadingState = computed(() => props.loading || props.modelsLoading)
const money = (value: number | null | undefined) => {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'
  const number = cnyNumber(amount)
  return number === '-' ? `$${amount.toFixed(4)}` : `¥${groupReading(number)}`
}
const count = (value: number | null | undefined) => value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString()
const facts = computed(() => !props.row ? [] : [
  { label: t('accountInsights.keys.lifetimeCost'), value: props.row.lifetimeCostUsd === null ? '—' : money(props.row.lifetimeCostUsd) },
  { label: t('accountInsights.keys.tokens'), value: count(props.row.totalTokens) },
  { label: t('accountInsights.keys.lastUse'), value: props.row.lastUsedAt ? formatDateTimeToMinute(props.row.lastUsedAt) : t('accountInsights.keys.neverUsed') },
])
/** Both tables name the same thing with the same word, and the kinds of token stand in the order of the chart's key. */
const dailyColumns = computed<Column[]>(() => [
  { key: 'date', label: t('accountInsights.charts.date'), mobileRole: 'title' },
  { key: 'requests', label: t('accountInsights.charts.requests'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'total_tokens', label: t('accountInsights.charts.tokens'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'input_tokens', label: t('accountInsights.drilldown.input'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'output_tokens', label: t('accountInsights.drilldown.output'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'cache_write_tokens', label: t('accountInsights.drilldown.cacheCreation'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'cache_read_tokens', label: t('accountInsights.drilldown.cacheRead'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'actual_cost', label: t('accountInsights.charts.actual'), formatter: money, mobileRole: 'corner' },
])
const modelColumns = computed<Column[]>(() => [
  { key: 'model', label: t('accountInsights.charts.model'), mobileRole: 'title' },
  { key: 'requests', label: t('accountInsights.charts.requests'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'total_tokens', label: t('accountInsights.charts.tokens'), formatter: count, mobileRole: 'pair', numeric: true },
  { key: 'actual_cost', label: t('accountInsights.charts.actual'), formatter: money, mobileRole: 'corner' },
])
const parts = computed(() => [
  { id: 'key-daily-usage', title: t('accountInsights.drilldown.dailyUsage'), columns: dailyColumns.value, rows: props.daily?.items ?? [], loading: dailyLoadingState.value, failed: props.dailyError, empty: t('accountInsights.empty.noUsage') },
  { id: 'key-model-split', title: t('accountInsights.drilldown.modelSplit'), columns: modelColumns.value, rows: props.models, loading: modelsLoadingState.value, failed: props.modelsError, empty: t('accountInsights.common.noData') },
])
</script>

<style scoped>
/* Rooms between two titles: a wall over them and one under them. */
:root body .account-key-facts:not(#ag):not(#ag) { border-block: 1px solid var(--ag-wall) !important; }
@media (min-width: 1280px) { :root body .account-key-facts:not(#ag) { display: none; } }
/* A long key name keeps to the band's one line. */
:root body .account-key-title:not(#ag):not(#ag) { display: block; align-content: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
