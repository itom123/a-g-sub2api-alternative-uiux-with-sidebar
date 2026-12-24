<template>
  <!-- Who used the most in the page's period and conditions. A row opens that user's records. -->
  <ListFrame ref="root" class="usage-ranking" :cards="compactCards">
    <!-- The API ranks from the top, so a newly chosen figure starts there (the key mounts the list anew); the same figure
         again turns the list over in place. -->
    <DataTable
      :key="sortBy"
      :cards="compactCards"
      :columns="columns"
      :data="rows"
      :loading="loading"
      :error="failed ? t('admin.usage.failedToLoad') : undefined"
      @retry="load"
      row-key="user_id"
      clickable-rows
      server-side-sort
      :default-sort-key="sortBy"
      default-sort-order="desc"
      @sort="onSort"
      @row-click="(row) => emit('select-user', row.user_id, row.email)"
    >
      <template #cell-user="{ row }">
        <span class="usage-ranked" :title="`${rowHint(row)}\n${t('admin.usage.tokenRanking.rowHint')}`">
          <span class="usage-rank">{{ row.rank }}</span>
          <UserEmail :id="row.user_id" :email="row.email" />
        </span>
      </template>
      <template v-for="metric in METRICS" :key="metric.key" #[`cell-${metric.key}`]="{ row }">
        <span class="tabular-nums" :class="{ 'usage-ranked-by': metric.key === sortBy }" :title="metric.exact?.(row[metric.key])">{{ metric.format(row[metric.key]) }}</span>
      </template>
      <template #empty><EmptyState :title="t('admin.dashboard.noDataAvailable')" /></template>
    </DataTable>
    <div v-if="!loading && items.length"><div class="ag-pagination" data-single>
      <p class="ag-pagination-count">{{ t('admin.usage.tokenRanking.userCount', { count: items.length }) }}</p>
    </div></div>
  </ListFrame>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getUserBreakdown, type UserBreakdownParams } from '@/api/admin/dashboard'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import UserEmail from './UserEmail.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import type { Column } from '@/components/common/types'
import { useCompactCards } from '@/composables/useCompactCards'
import type { UserBreakdownItem } from '@/types'
import { groupReading } from '@/utils/currency'
import { formatCompactNumber, formatCostFixed } from '@/utils/format'

const props = defineProps<{
  startDate: string
  endDate: string
  filters: Record<string, unknown>
  model?: string
}>()
/** How many users the ranking holds; chosen in the page's tool row. */
const limit = defineModel<number>('limit', { default: 50 })
const emit = defineEmits<{ 'select-user': [userId: number, email: string] }>()

const { t } = useI18n()

type SortKey = NonNullable<UserBreakdownParams['sort_by']>
type RankedUser = UserBreakdownItem & { rank: number }
const METRICS: Array<{ key: SortKey; label: string; format: (value: number) => string; exact?: (value: number) => string }> = [
  { key: 'requests', label: 'requests', format: (value) => value.toLocaleString() },
  { key: 'input_tokens', label: 'inputTokens', format: formatCompactNumber },
  { key: 'output_tokens', label: 'outputTokens', format: formatCompactNumber },
  { key: 'cache_tokens', label: 'cacheTokens', format: formatCompactNumber },
  { key: 'total_tokens', label: 'totalTokens', format: formatCompactNumber },
  { key: 'actual_cost', label: 'cost', format: (value) => `¥${groupReading(formatCostFixed(value, 2))}`, exact: (value) => `¥${groupReading(formatCostFixed(value, 4))}` },
]
const columns = computed<Column[]>(() => [
  { key: 'user', label: t('admin.usage.tokenRanking.columns.user'), mobileRole: 'title' },
  ...METRICS.map((metric) => ({ key: metric.key, label: t(`admin.usage.tokenRanking.columns.${metric.label}`), sortable: true, mobileRole: 'pair' as const, numeric: true })),
])

const root = ref<InstanceType<typeof ListFrame> | null>(null)
const rootElement = () => root.value?.$el as HTMLElement | undefined
const compactCards = useCompactCards(root)
const items = ref<UserBreakdownItem[]>([])
const loading = ref(false)
const failed = ref(false)
const sortBy = ref<SortKey>('total_tokens')
const order = ref<'asc' | 'desc'>('desc')
let reqSeq = 0

const rows = computed<RankedUser[]>(() => {
  const ranked = items.value.map((item, index) => ({ ...item, rank: index + 1 }))
  return order.value === 'desc' ? ranked : ranked.reverse()
})
/** The number tells two accounts of one name apart; without an address it is the name already. */
const rowHint = (user: UserBreakdownItem) => user.email ? `${user.email} · #${user.user_id}` : `#${user.user_id}`

function onSort(key: string, next: 'asc' | 'desc') {
  if (key === sortBy.value) {
    order.value = next
    return
  }
  const focused = rootElement()?.contains(document.activeElement) ?? false
  sortBy.value = key as SortKey
  order.value = 'desc'
  void load()
  if (focused) void nextTick(() => rootElement()?.querySelector<HTMLElement>('th[aria-sort="descending"]')?.focus())
}

const load = async () => {
  const seq = ++reqSeq
  loading.value = true
  try {
    const params: UserBreakdownParams = {
      ...props.filters,
      start_date: props.startDate,
      end_date: props.endDate,
      sort_by: sortBy.value,
      limit: limit.value,
    }
    if (props.model) params.model = props.model
    const res = await getUserBreakdown(params)
    if (seq !== reqSeq) return
    items.value = res.users || []
    failed.value = false
  } catch {
    if (seq !== reqSeq) return
    items.value = []
    failed.value = true
  } finally {
    if (seq === reqSeq) loading.value = false
  }
}

// Reload when the shared filters, the date range, the model or the length of the list change.
watch(
  () => [props.startDate, props.endDate, props.model, limit.value, JSON.stringify(props.filters)],
  () => load(),
  { immediate: true }
)

defineExpose({ reload: load })
</script>

<style scoped>
/* The rank is a column of its own inside the name's room, so the name's column is the wider for it. The sum the list is
   sorted by has room for its mark, the last column for its wider padding; the rest are equal. */
:root body .usage-ranking :deep(.table-wrapper tr > [data-column='user']):not(#ag):not(#ag) { width: 25%; }
:root body .usage-ranking :deep(.table-wrapper tr > [data-column='total_tokens']):not(#ag):not(#ag) { width: 15.5%; }
:root body .usage-ranking :deep(.table-wrapper tr > [data-column='actual_cost']):not(#ag):not(#ag) { width: 13%; }
.usage-ranked { display: grid; grid-template-columns: var(--ag-size-xs) minmax(0, 1fr); align-items: center; gap: var(--ag-space-03); }
:root body .usage-rank:not(#ag) { font-size: var(--ag-type-caption) !important; font-weight: 400; font-variant-numeric: tabular-nums; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.usage-ranked-by { font-weight: 600; }
</style>
