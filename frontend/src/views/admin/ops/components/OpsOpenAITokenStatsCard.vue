<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import { opsAPI, type OpsOpenAITokenStatsItem, type OpsOpenAITokenStatsResponse, type OpsOpenAITokenStatsTimeRange } from '@/api/admin/ops'
import { formatNumber } from '@/utils/format'

interface Props {
  platformFilter?: string
  groupIdFilter?: number | null
  refreshToken: number
}

type ViewMode = 'topn' | 'pagination'

const props = withDefaults(defineProps<Props>(), {
  platformFilter: '',
  groupIdFilter: null
})

const { t } = useI18n()

const loading = ref(false)
const errorMessage = ref('')
const response = ref<OpsOpenAITokenStatsResponse | null>(null)

const timeRange = ref<OpsOpenAITokenStatsTimeRange>('30d')
const viewMode = ref<ViewMode>('topn')
const topN = ref<number>(20)
const page = ref<number>(1)
const pageSize = ref<number>(20)

const items = computed(() => response.value?.items ?? [])
const total = computed(() => response.value?.total ?? 0)
const totalPages = computed(() => {
  if (viewMode.value !== 'pagination') return 1
  const size = pageSize.value > 0 ? pageSize.value : 20
  return Math.max(1, Math.ceil(total.value / size))
})

const timeRangeOptions = computed(() => [
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '1d', label: t('admin.ops.timeRange.1d') },
  { value: '15d', label: t('admin.ops.timeRange.15d') },
  { value: '30d', label: t('admin.ops.timeRange.30d') }
])

const viewModeOptions = computed(() => [
  { value: 'topn', label: t('admin.ops.openaiTokenStats.viewModeTopN') },
  { value: 'pagination', label: t('admin.ops.openaiTokenStats.viewModePagination') }
])

const topNOptions = computed(() => [
  { value: 10, label: 'Top 10' },
  { value: 20, label: 'Top 20' },
  { value: 50, label: 'Top 50' },
  { value: 100, label: 'Top 100' }
])

const pageSizeOptions = computed(() => [
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 50, label: '50' },
  { value: 100, label: '100' }
])

function formatRate(v?: number | null): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—'
  return v.toFixed(2)
}

function formatInt(v?: number | null): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—'
  return formatNumber(Math.round(v))
}

const columns = computed<Array<{ key: string; label: string; text: (row: OpsOpenAITokenStatsItem) => string }>>(() => [
  { key: 'model', label: t('admin.ops.openaiTokenStats.table.model'), text: (row) => row.model },
  { key: 'requests', label: t('admin.ops.openaiTokenStats.table.requestCount'), text: (row) => formatInt(row.request_count) },
  { key: 'speed', label: t('admin.ops.openaiTokenStats.table.avgTokensPerSec'), text: (row) => formatRate(row.avg_tokens_per_sec) },
  { key: 'ttft', label: t('admin.ops.openaiTokenStats.table.avgFirstTokenMs'), text: (row) => formatRate(row.avg_first_token_ms) },
  { key: 'output', label: t('admin.ops.openaiTokenStats.table.totalOutputTokens'), text: (row) => formatInt(row.total_output_tokens) },
  { key: 'duration', label: t('admin.ops.openaiTokenStats.table.avgDurationMs'), text: (row) => formatInt(row.avg_duration_ms) },
  { key: 'samples', label: t('admin.ops.openaiTokenStats.table.requestsWithFirstToken'), text: (row) => formatInt(row.requests_with_first_token) }
])

function buildParams() {
  const params: Record<string, any> = {
    time_range: timeRange.value,
    platform: props.platformFilter || undefined,
    group_id: typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0 ? props.groupIdFilter : undefined
  }

  if (viewMode.value === 'topn') {
    params.top_n = topN.value
  } else {
    params.page = page.value
    params.page_size = pageSize.value
  }
  return params
}

async function loadData() {
  loading.value = true
  errorMessage.value = ''
  try {
    response.value = await opsAPI.getOpenAITokenStats(buildParams())
    // 防御：若 total 变化导致当前页超出最大页，则回退到末页并重新拉取一次。
    if (viewMode.value === 'pagination' && page.value > totalPages.value) {
      page.value = totalPages.value
      response.value = await opsAPI.getOpenAITokenStats(buildParams())
    }
  } catch (err: any) {
    console.error('[OpsOpenAITokenStatsCard] Failed to load data', err)
    response.value = null
    errorMessage.value = err?.message || t('admin.ops.openaiTokenStats.failedToLoad')
  } finally {
    loading.value = false
  }
}

watch(
  () => ({
    timeRange: timeRange.value,
    viewMode: viewMode.value,
    topN: topN.value,
    page: page.value,
    pageSize: pageSize.value,
    platform: props.platformFilter,
    groupId: props.groupIdFilter,
    refreshToken: props.refreshToken
  }),
  (next, prev) => {
    // 避免“筛选变化 -> 重置页码 -> 触发两次请求”：
    // 先只重置页码，等待下一次 watch（仅 page 变化）再发起请求。
    const filtersChanged = !prev ||
      next.timeRange !== prev.timeRange ||
      next.viewMode !== prev.viewMode ||
      next.pageSize !== prev.pageSize ||
      next.platform !== prev.platform ||
      next.groupId !== prev.groupId

    if (next.viewMode === 'pagination' && filtersChanged && next.page !== 1) {
      page.value = 1
      return
    }

    void loadData()
  },
  { immediate: true }
)

function onPrevPage() {
  if (viewMode.value !== 'pagination') return
  if (page.value > 1) page.value -= 1
}

function onNextPage() {
  if (viewMode.value !== 'pagination') return
  if (page.value < totalPages.value) page.value += 1
}
</script>

<template>
  <section class="ag-section" data-testid="ops-token-stats">
    <TitleCard :title="t('admin.ops.openaiTokenStats.title')">
      <template #left><Select class="ag-fill" :aria-label="t('admin.ops.systemLogs.timeRange')" v-model="timeRange" :options="timeRangeOptions" :searchable="false" /></template>
      <template #right>
        <Select class="ag-fill" :aria-label="t('admin.dashboard.viewSwitch')" v-model="viewMode" :options="viewModeOptions" :searchable="false" />
      </template>
    </TitleCard>
    <div class="ag-band">
      <p v-if="errorMessage" class="ops-error" role="alert">{{ errorMessage }}</p>
      <div v-if="loading" class="ag-room-state"><LoadingSpinner size="md" /></div>
      <EmptyState v-else-if="items.length === 0" :title="errorMessage ? '—' : t('admin.ops.openaiTokenStats.empty')" />
      <div v-else class="max-h-[420px] overflow-auto">
        <table class="ag-ranks" style="--ag-ranks: 3">
          <thead>
            <tr>
              <th v-for="column in columns" :key="column.key" scope="col">{{ column.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in items" :key="row.model">
              <td v-for="(column, index) in columns" :key="column.key" :class="{ 'ag-ranks-name': index === 0 }" :data-label="column.label" :title="index === 0 ? row.model : column.label">{{ column.text(row) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer v-if="!loading && !errorMessage && total > 0" class="ops-pages">
        <Select v-if="viewMode === 'topn'" class="ag-fill" :aria-label="t('admin.ops.openaiTokenStats.viewModeTopN')" v-model="topN" :options="topNOptions" :searchable="false" />
        <Select v-else class="ag-fill" :aria-label="t('pagination.perPage')" v-model="pageSize" :options="pageSizeOptions" :searchable="false" />
        <button v-if="viewMode === 'pagination'" type="button" class="btn btn-secondary" :disabled="loading || page <= 1" @click="onPrevPage">{{ t('admin.ops.openaiTokenStats.prevPage') }}</button>
        <button v-if="viewMode === 'pagination'" type="button" class="btn btn-secondary" :disabled="loading || page >= totalPages" @click="onNextPage">{{ t('admin.ops.openaiTokenStats.nextPage') }}</button>
        <p>{{ viewMode === 'pagination' ? t('admin.ops.openaiTokenStats.pageInfo', { page, total: totalPages }) : t('admin.ops.openaiTokenStats.totalModels', { total }) }}</p>
      </footer>
    </div>
  </section>
</template>

<style scoped>
:root body .ag-ranks td.ag-ranks-name:not(#ag) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .ops-error:not(#ag) { margin: 0; padding: 12px calc(var(--ag-u) * 1.5); font-size: var(--ag-type-caption); line-height: 20px; text-align: center; color: var(--ag-crit-ink) !important; }
/* The foot is equal rooms: how many, back, on, and where you are. */
.ops-pages { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 1px; border-top: 1px solid var(--ag-rule); background: var(--ag-rule); }
.ops-pages > * { min-width: 0; background: var(--ag-paper); }
:root body .ops-pages > .btn:not(#ag) { justify-content: center; width: 100%; min-height: var(--ag-band); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-caption); }
:root body .ops-pages > p:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; font-size: var(--ag-type-caption); line-height: 20px; }
@media (max-width: 767px) { .ops-pages { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
