<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import DataTable from '@/components/common/DataTable.vue'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import type { Column } from '@/components/common/types'
import { useCompactCards } from '@/composables/useCompactCards'
import { opsAPI, type OpsOpenAITokenStatsResponse, type OpsOpenAITokenStatsTimeRange } from '@/api/admin/ops'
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

const room = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(room)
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

const columns = computed<Column[]>(() => {
  const figure = (key: string, label: string, formatter: (value?: number | null) => string): Column => ({ key, label: t(`admin.ops.openaiTokenStats.table.${label}`), numeric: true, mobileRole: 'pair', formatter })
  return [
    { key: 'model', label: t('admin.ops.openaiTokenStats.table.model'), width: 280, mobileRole: 'title' },
    figure('request_count', 'requestCount', formatInt),
    figure('avg_tokens_per_sec', 'avgTokensPerSec', formatRate),
    figure('avg_first_token_ms', 'avgFirstTokenMs', formatRate),
    figure('total_output_tokens', 'totalOutputTokens', formatInt),
    figure('avg_duration_ms', 'avgDurationMs', formatInt),
    figure('requests_with_first_token', 'requestsWithFirstToken', formatInt)
  ]
})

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
  <section ref="room" class="ag-section" data-testid="ops-token-stats">
    <TitleCard :title="t('admin.ops.openaiTokenStats.title')">
      <template #left><Select class="ag-fill" :aria-label="t('admin.ops.systemLogs.timeRange')" v-model="timeRange" :options="timeRangeOptions" :searchable="false" /></template>
      <template #right>
        <Select class="ag-fill" :aria-label="t('admin.dashboard.viewSwitch')" v-model="viewMode" :options="viewModeOptions" :searchable="false" />
      </template>
    </TitleCard>
    <div class="ag-band">
      <!-- A new range keeps the old rows until the new ones are here: the page does not jump. -->
      <DataTable class="max-h-[420px] overflow-auto" :columns="columns" :data="items" :loading="loading && !items.length" :error="errorMessage" :lines="1" :cards="compactCards" row-key="model" @retry="loadData">
        <!-- One line a model, so every row is as high as the next; the whole of a longer name is its hint, and a card shows it. -->
        <template #cell-model="{ row, mobile }"><template v-if="mobile">{{ row.model }}</template><span v-else class="ops-model" :title="row.model">{{ row.model }}</span></template>
        <template #empty><EmptyState :title="t('admin.ops.openaiTokenStats.empty')" /></template>
      </DataTable>
      <!-- The foot of a list: where you are, back and on, how many. -->
      <footer v-if="!errorMessage && total > 0" class="ag-pagination ops-pages">
        <p class="ag-pagination-count">{{ viewMode === 'pagination' ? t('admin.ops.openaiTokenStats.pageInfo', { page, total: totalPages }) : t('admin.ops.openaiTokenStats.totalModels', { total }) }}</p>
        <div v-if="viewMode === 'pagination'" class="ag-pagination-pages">
          <button type="button" class="ag-pager" :title="t('admin.ops.openaiTokenStats.prevPage')" :aria-label="t('admin.ops.openaiTokenStats.prevPage')" :disabled="loading || page <= 1" @click="onPrevPage"><Icon name="chevronLeft" size="sm" aria-hidden="true" /></button>
          <button type="button" class="ag-pager" :title="t('admin.ops.openaiTokenStats.nextPage')" :aria-label="t('admin.ops.openaiTokenStats.nextPage')" :disabled="loading || page >= totalPages" @click="onNextPage"><Icon name="chevronRight" size="sm" aria-hidden="true" /></button>
        </div>
        <div class="ag-pagination-size">
          <Select v-if="viewMode === 'topn'" class="ag-fill" :aria-label="t('admin.ops.openaiTokenStats.viewModeTopN')" v-model="topN" :options="topNOptions" :searchable="false" />
          <Select v-else class="ag-fill" :aria-label="t('pagination.perPage')" v-model="pageSize" :options="pageSizeOptions" :searchable="false" />
        </div>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.ops-model { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .ops-pages:not(#ag):not(#ag) { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.ops-pages > .ag-pagination-size { width: var(--ag-space-13); }
@media (max-width: 639px) { .ops-pages > .ag-pagination-size { grid-column: 1; grid-row: 2; } }
</style>
