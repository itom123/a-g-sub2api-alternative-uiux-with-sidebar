<template>
  <AppLayout>
    <div class="ag-set">
      <UsageScope v-model:start-date="startDate" v-model:end-date="endDate" :active="filterCount" @change="onDateRangeChange">
        <UsageFilterRooms v-if="activeTab === 'errors'" :count="4" :active="filterCount" @reset="resetFilters">
          <Select v-model="errorFilter.api_key_id" v-bind="room(errorFilter.api_key_id, t('usage.errors.keyName'))" :options="errorKeyOptions" @change="applyErrorFilters" />
          <Select
            v-model="errorFilter.model"
            v-bind="room(errorFilter.model, t('usage.errors.model'))"
            :options="errorModelOptions"
            searchable
            creatable
            clearable
            :placeholder="t('usage.errors.modelPlaceholder')"
            @change="applyErrorFilters"
          />
          <Select v-model="errorFilter.category" v-bind="room(errorFilter.category, t('usage.errors.category'))" :options="errorCategoryOptions" @change="applyErrorFilters" />
          <Select v-model="errorFilter.status_code" v-bind="room(errorFilter.status_code, t('usage.errors.status'))" :options="errorStatusOptions" @change="applyErrorFilters" />
        </UsageFilterRooms>
        <UsageFilterRooms v-else :count="subscriptionFeatureEnabled ? 7 : 6" :active="filterCount" @reset="resetFilters">
          <Select v-model="apiKeyFilter" v-bind="room(apiKeyFilter, t('usage.apiKeyFilter'))" :options="apiKeyOptions" @change="applyFilters" />
          <Select v-model="modelFilter" v-bind="room(modelFilter, t('usage.model'))" :options="modelOptions" searchable @change="applyFilters" />
          <Select v-model="groupFilter" v-bind="room(groupFilter, t('admin.usage.group'))" :options="groupOptions" searchable @change="applyFilters" />
          <Select v-model="requestTypeFilter" v-bind="room(requestTypeFilter, t('usage.type'))" :options="requestTypeOptions" @change="applyFilters" />
          <Select v-model="filters.native_compaction_v2" v-bind="room(filters.native_compaction_v2, t('usage.compactionFilter'))" :options="compactionOptions" @change="applyFilters" />
          <Select v-if="subscriptionFeatureEnabled" v-model="filters.billing_type" v-bind="room(filters.billing_type, t('admin.usage.billingType'))" :options="billingTypeOptions" @change="applyFilters" />
          <Select v-model="filters.billing_mode" v-bind="room(filters.billing_mode, t('admin.usage.billingMode'))" :options="billingModeOptions" @change="applyFilters" />
        </UsageFilterRooms>
      </UsageScope>

      <UsageStatsCards v-if="usageStats || endpointStatsLoading" :stats="usageStats" :show-account-cost="false" />
      <div v-else class="ag-room-state usage-figures-state"><EmptyState shape="rows" compact retry :title="t('usage.statsUnavailable')" @retry="loadStats" /></div>

      <ViewTabs :model-value="activeTab" id-base="usage" :tabs="detailTabs" :label="t('usage.title')" @update:model-value="switchTab" />

      <!-- What the tab shows: its tools standing free over it, then its frame. -->
      <div :id="`usage-panel-${activeTab}`" ref="panel" class="ag-part" role="tabpanel" :aria-labelledby="`usage-tab-${activeTab}`">
        <div class="ag-controls">
          <UsageTools :busy="busy" @refresh="refreshData">
            <Select v-if="activeTab === 'charts'" v-model="granularity" :aria-label="t('dashboard.granularity')" :title="t('dashboard.granularity')" :options="granularityOptions" :searchable="false" @change="loadChartData" />
            <UsageColumnMenu v-else-if="activeTab === 'errors'" :columns="errToggleableColumns" :hidden="errHiddenColumns" @toggle="toggleErrColumn" />
            <template v-else>
              <UsageColumnMenu :columns="toggleableColumns" :hidden="hiddenColumns" @toggle="toggleColumn" />
              <button type="button" class="btn btn-secondary" :disabled="exporting" @click="exportToCSV">
                {{ exporting ? t('usage.exporting') : t('usage.exportCsv') }}
              </button>
            </template>
          </UsageTools>
        </div>

        <!-- A plot that could not be read must not pass for "nothing used". -->
        <ReadFailed v-if="activeTab === 'charts' && chartsFailed && !noChartRead" :message="t('usage.chartsFailed')" @retry="loadCharts" />
        <div v-if="activeTab === 'charts' && noChartRead" class="ag-rooms" style="--ag-rooms: 1">
          <EmptyState role="alert" retry :title="t('usage.chartsFailed')" @retry="loadCharts" />
        </div>
        <div v-else-if="activeTab === 'charts'" class="ag-rooms" style="--ag-rooms: 1">
          <div class="ag-rooms" style="--ag-rooms: 1"><TokenUsageTrend total-above :trend-data="trendData" :loading="chartsLoading" /></div>
          <ModelDistributionChart
            v-model:metric="modelDistributionMetric"
            :model-stats="requestedModelStats"
            :loading="modelStatsLoading"
            :show-source-toggle="false"
            :show-metric-toggle="true"
            :enable-breakdown="false"
            :show-account-cost="false"
            :start-date="startDate"
            :end-date="endDate"
          />
          <ChartTwins>
            <GroupDistributionChart
              v-model:metric="groupDistributionMetric"
              :group-stats="groupStats"
              :loading="chartsLoading"
              :show-metric-toggle="true"
              :enable-breakdown="false"
              :show-account-cost="false"
              :start-date="startDate"
              :end-date="endDate"
            />
            <EndpointDistributionChart
              v-model:source="endpointDistributionSource"
              v-model:metric="endpointDistributionMetric"
              :endpoint-stats="inboundEndpointStats"
              :upstream-endpoint-stats="upstreamEndpointStats"
              :endpoint-path-stats="endpointPathStats"
              :loading="endpointStatsLoading"
              :show-source-toggle="false"
              :show-metric-toggle="true"
              :enable-breakdown="false"
              :show-account-cost="false"
              :title="t('usage.endpointDistribution')"
              :start-date="startDate"
              :end-date="endDate"
            />
          </ChartTwins>
        </div>

        <!-- As cards, each record is a frame of its own, so the list draws none around them. -->
        <div v-else-if="activeTab === 'usage'" :class="cards ? 'ag-frameless' : 'ag-rooms'" style="--ag-rooms: 1">
          <UsageTable
            :data="usageLogs"
            :loading="loading"
            :error="logsFailed && !usageLogs.length ? t('usage.failedToLoad') : undefined"
            :columns="visibleColumns"
            :server-side-sort="true"
            :show-account-billing="false"
            :show-upstream-endpoint="false"
            default-sort-key="created_at"
            default-sort-order="desc"
            @retry="loadLogs"
            @sort="handleSort"
            @ipGeoBatchFailed="handleIpGeoBatchFailed"
          />
          <div v-if="pagination.total > 0">
            <Pagination
              :page="pagination.page"
              :total="pagination.total"
              :page-size="pagination.page_size"
              @update:page="handlePageChange"
              @update:pageSize="handlePageSizeChange"
            />
          </div>
        </div>

        <UserErrorRequestsTable
          v-else
          :rows="errorRows"
          :total="errorTotal"
          :loading="errorLoading"
          :page="errorPage"
          :page-size="errorPageSize"
          :visible-column-keys="errVisibleColumnKeys"
          :failed="errorFailed"
          @retry="loadErrors"
          @sort="onErrorSort"
          @update:page="onErrorPage"
          @update:pageSize="onErrorPageSize"
          @ipGeoBatchFailed="handleIpGeoBatchFailed"
        />
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { cnyNumber } from '@/utils/currency'
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { keysAPI, usageAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ReadFailed from '@/components/admin/dashboard/ReadFailed.vue'
import Pagination from '@/components/common/Pagination.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import UsageColumnMenu from '@/components/admin/usage/UsageColumnMenu.vue'
import UsageFilterRooms from '@/components/admin/usage/UsageFilterRooms.vue'
import UsageScope from '@/components/admin/usage/UsageScope.vue'
import UsageStatsCards from '@/components/admin/usage/UsageStatsCards.vue'
import UsageTools from '@/components/admin/usage/UsageTools.vue'
import { isFilterSet } from '@/components/admin/usage/usageFilterFields'
import UsageTable from '@/components/admin/usage/UsageTable.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import GroupDistributionChart from '@/components/charts/GroupDistributionChart.vue'
import EndpointDistributionChart from '@/components/charts/EndpointDistributionChart.vue'
import ChartTwins from '@/components/charts/ChartTwins.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import UserErrorRequestsTable from '@/components/user/UserErrorRequestsTable.vue'
import { useCompactCards } from '@/composables/useCompactCards'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { formatReasoningEffort } from '@/utils/format'
import { getBillingModeLabel, getDisplayBillingMode as resolveDisplayBillingMode } from '@/utils/billingMode'
import { resolveUsageRequestType, requestTypeToLegacyStream } from '@/utils/usageRequestType'
import type {
  ApiKey,
  EndpointStat,
  Group,
  GroupStat,
  ModelStat,
  TrendDataPoint,
  UsageLog,
  UsageQueryParams,
  UsageStatsResponse,
  UserErrorRequest,
} from '@/types'
import type { Column } from '@/components/common/types'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'

const { t } = useI18n()
const appStore = useAppStore()

type DistributionMetric = 'tokens' | 'actual_cost'
type EndpointSource = 'inbound' | 'upstream' | 'path'

const usageStats = ref<UsageStatsResponse | null>(null)
const usageLogs = ref<UsageLog[]>([])
const trendData = ref<TrendDataPoint[]>([])
const requestedModelStats = ref<ModelStat[]>([])
const groupStats = ref<GroupStat[]>([])
const inboundEndpointStats = ref<EndpointStat[]>([])
const upstreamEndpointStats = ref<EndpointStat[]>([])
const endpointPathStats = ref<EndpointStat[]>([])

const loading = ref(false)
/** The records could not be read: a list without any says so and offers to read again. */
const logsFailed = ref(false)
const chartsLoading = ref(false)
const modelStatsLoading = ref(false)
const endpointStatsLoading = ref(false)
const trendFailed = ref(false)
const modelStatsFailed = ref(false)
const chartsFailed = computed(() => trendFailed.value || modelStatsFailed.value)
/** Not one plot has anything to draw: the frame says so instead of four empty rooms. */
const noChartRead = computed(() => trendFailed.value && modelStatsFailed.value && !endpointStatsLoading.value && !inboundEndpointStats.value.length)
const exporting = ref(false)
const errorRows = ref<UserErrorRequest[]>([])
const errorLoading = ref(false)
const errorFailed = ref(false)
const errorPage = ref(1)
const errorPageSize = ref(20)
const errorSortBy = ref('created_at')
const errorSortOrder = ref<'asc' | 'desc'>('desc')
const errorTotal = ref(0)
const errorFilter = ref<{ model: string | null; category: string; api_key_id: number | null; status_code: number | null }>({
  model: '',
  category: '',
  api_key_id: null,
  status_code: null,
})

const errorKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allKeys') },
  ...apiKeys.value.map((k) => ({ value: k.id, label: k.name })),
])

// 模型候选取自当前已加载错误中出现过的模型；creatable 允许输入任意片段做后端模糊。
const errorModelOptions = computed<SelectOption[]>(() => {
  const seen = new Set<string>()
  const opts: SelectOption[] = []
  for (const r of errorRows.value) {
    if (r.model && !seen.has(r.model)) {
      seen.add(r.model)
      opts.push({ value: r.model, label: r.model })
    }
  }
  return opts
})

const errorCategoryCodes = ['auth', 'rate_limit', 'quota', 'invalid_request', 'service_unavailable', 'upstream', 'internal', 'cyber']

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('usage.errors.allCategories') },
  ...errorCategoryCodes.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

// 状态码候选用固定常用列表(与管理端 UsageFilters 共用常量),不受当前页数据限制:
// 后端 status_code 过滤对全量生效,若只列当前页出现过的码,用户就选不到仅在后续页的码。
const errorStatusOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: String(c) })),
])

const applyErrorFilters = () => {
  errorPage.value = 1
  void loadErrors()
}

let abortController: AbortController | null = null
let chartReqSeq = 0
let statsReqSeq = 0
let errorReqSeq = 0
let modelStatsReqSeq = 0

const formatLocalDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const getLast24HoursRangeDates = () => {
  const end = new Date()
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000)
  return { start: formatLocalDate(start), end: formatLocalDate(end) }
}

const getGranularityForRange = (start: string, end: string): 'day' | 'hour' => {
  const startTime = new Date(`${start}T00:00:00`).getTime()
  const endTime = new Date(`${end}T00:00:00`).getTime()
  return Math.ceil((endTime - startTime) / (1000 * 60 * 60 * 24)) <= 1 ? 'hour' : 'day'
}

const defaultRange = getLast24HoursRangeDates()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)
const granularity = ref<'day' | 'hour'>(getGranularityForRange(startDate.value, endDate.value))

const modelDistributionMetric = ref<DistributionMetric>('tokens')
const groupDistributionMetric = ref<DistributionMetric>('tokens')
const endpointDistributionMetric = ref<DistributionMetric>('tokens')
const endpointDistributionSource = ref<EndpointSource>('inbound')
const activeTab = ref<'usage' | 'errors' | 'charts'>('usage')
const errorViewEnabled = computed(() => appStore.cachedPublicSettings?.allow_user_view_error_requests ?? false)
/** Records first: they are what the page is named for. The charts are one tab away. */
const detailTabs = computed(() => [
  { value: 'usage' as const, label: t('usage.tabs.usage') },
  { value: 'charts' as const, label: t('usage.tabs.charts') },
  ...(errorViewEnabled.value ? [{ value: 'errors' as const, label: t('usage.tabs.errors') }] : []),
])

const filters = ref<UsageQueryParams>({
  start_date: startDate.value,
  end_date: endDate.value,
  request_type: undefined,
  native_compaction_v2: null,
  billing_type: null,
  billing_mode: null,
})

// Select uses null for the All option. The query omits an unset field.
function optionalFilter<K extends keyof UsageQueryParams>(key: K) {
  return computed({
    get: () => filters.value[key] ?? null,
    set: (value: UsageQueryParams[K] | null) => { filters.value[key] = value ?? undefined },
  })
}
const apiKeyFilter = optionalFilter('api_key_id')
const groupFilter = optionalFilter('group_id')
const modelFilter = optionalFilter('model')
const requestTypeFilter = optionalFilter('request_type')

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
})
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc',
})

const granularityOptions = computed<SelectOption[]>(() => [
  { value: 'day', label: t('admin.dashboard.day') },
  { value: 'hour', label: t('admin.dashboard.hour') },
])
const requestTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
])
const compactionOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') },
])
// 订阅功能关闭后只剩余额计费，「计费类型」筛选（余额/订阅）失去意义，整块隐藏。
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const billingTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') },
])
const billingModeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') },
])

const apiKeys = ref<ApiKey[]>([])
const groups = ref<Group[]>([])
const modelOptionValues = ref<string[]>([])

const apiKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allApiKeys') },
  ...apiKeys.value.map((key) => ({ value: key.id, label: key.name })),
])
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...groups.value.map((group) => ({ value: group.id, label: group.name })),
])
const modelOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allModels') },
  ...modelOptionValues.value.map((model) => ({ value: model, label: model })),
])

const normalizedFilters = computed<UsageQueryParams>(() => {
  const requestType = filters.value.request_type
  const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
  return {
    ...filters.value,
    start_date: startDate.value,
    end_date: endDate.value,
    stream: legacyStream === null ? undefined : legacyStream,
  }
})

const buildUsageListParams = (page: number, pageSize: number): UsageQueryParams => ({
  page,
  page_size: pageSize,
  ...normalizedFilters.value,
  sort_by: sortState.sort_by,
  sort_order: sortState.sort_order,
})

const loadLogs = async () => {
  abortController?.abort()
  const controller = new AbortController()
  abortController = controller
  loading.value = true
  logsFailed.value = false
  try {
    const res = await usageAPI.query(buildUsageListParams(pagination.page, pagination.page_size), {
      signal: controller.signal,
    })
    if (!controller.signal.aborted) {
      usageLogs.value = res.items
      pagination.total = res.total
    }
  } catch (error: any) {
    if (error?.name !== 'AbortError' && error?.code !== 'ERR_CANCELED') {
      logsFailed.value = true
      // An empty list says it in its own place; only a list that stays needs the notice.
      if (usageLogs.value.length) appStore.showError(t('usage.failedToLoad'))
    }
  } finally {
    if (abortController === controller) loading.value = false
  }
}

let statsAsked = ''
const loadStats = async () => {
  const seq = ++statsReqSeq
  // A refresh keeps the figures on the screen until the new ones are here. Another key or period does not: its totals
  // would stand under the wrong name.
  const asked = JSON.stringify(normalizedFilters.value)
  if (asked !== statsAsked) usageStats.value = null
  statsAsked = asked
  endpointStatsLoading.value = true
  try {
    const stats = await usageAPI.getStats(normalizedFilters.value)
    if (seq !== statsReqSeq) return
    usageStats.value = stats
    inboundEndpointStats.value = stats.endpoints || []
    upstreamEndpointStats.value = []
    endpointPathStats.value = []
  } catch (error) {
    if (seq !== statsReqSeq) return
    console.error('Failed to load usage stats:', error)
    usageStats.value = null
    inboundEndpointStats.value = []
    upstreamEndpointStats.value = []
    endpointPathStats.value = []
  } finally {
    if (seq === statsReqSeq) endpointStatsLoading.value = false
  }
}

const loadModelStats = async () => {
  const seq = ++modelStatsReqSeq
  modelStatsLoading.value = true
  modelStatsFailed.value = false
  try {
    const response = await usageAPI.getDashboardModels({
      ...normalizedFilters.value,
      model_source: 'requested',
    })
    if (seq !== modelStatsReqSeq) return
    requestedModelStats.value = response.models || []
    refreshModelOptions(response.models || [])
  } catch (error) {
    if (seq !== modelStatsReqSeq) return
    console.error('Failed to load model stats:', error)
    requestedModelStats.value = []
    modelStatsFailed.value = true
  } finally {
    if (seq === modelStatsReqSeq) modelStatsLoading.value = false
  }
}

const loadChartData = async () => {
  const seq = ++chartReqSeq
  chartsLoading.value = true
  trendFailed.value = false
  try {
    const snapshot = await usageAPI.getDashboardSnapshotV2({
      ...normalizedFilters.value,
      granularity: granularity.value,
      include_trend: true,
      include_model_stats: false,
      include_group_stats: true,
    })
    if (seq !== chartReqSeq) return
    trendData.value = snapshot.trend || []
    groupStats.value = snapshot.groups || []
  } catch (error) {
    if (seq !== chartReqSeq) return
    console.error('Failed to load chart data:', error)
    trendData.value = []
    groupStats.value = []
    trendFailed.value = true
  } finally {
    if (seq === chartReqSeq) chartsLoading.value = false
  }
}

/** Both reads of the charts again, and the figures the third one shares with the page when they are missing too. */
const loadCharts = () => {
  void loadModelStats()
  void loadChartData()
  if (!usageStats.value) void loadStats()
}

const refreshModelOptions = (models: ModelStat[]) => {
  const current = filters.value.model
  const set = new Set(modelOptionValues.value)
  models.forEach((item) => {
    if (item.model) set.add(item.model)
  })
  if (current) set.add(current)
  modelOptionValues.value = Array.from(set).sort()
}

/** The list's own measure (DataTable, useCompactCards): it shows cards below 1024px, or in less than 900px. */
const panel = ref<HTMLElement | null>(null)
const compact = useCompactCards(panel)
const wide = useMediaQuery('(min-width: 1024px)')
const cards = computed(() => !wide.value || compact.value)
/** The conditions that narrow the view on screen, counted on the Filters button. */
const filterCount = computed(() => {
  const [source, keys] = activeTab.value === 'errors'
    ? [errorFilter.value, ['api_key_id', 'model', 'category', 'status_code']]
    : [filters.value, ['api_key_id', 'model', 'group_id', 'request_type', 'native_compaction_v2', 'billing_type', 'billing_mode']]
  return keys.filter((key) => isFilterSet((source as Record<string, unknown>)[key])).length
})
/** A condition's room says its value; its name is its accessible name and its hint. */
const room = (value: unknown, name: string) => ({ ariaLabel: name, title: name, 'data-set': isFilterSet(value) || undefined })
/** The view on screen is loading: its reload button turns and waits. */
const busy = computed(() => activeTab.value === 'errors' ? errorLoading.value : activeTab.value === 'charts' ? chartsLoading.value || modelStatsLoading.value : loading.value)

const applyFilters = () => {
  pagination.page = 1
  void loadLogs()
  void loadStats()
  void loadModelStats()
  void loadChartData()
  resetErrorRows()
}

const refreshData = () => {
  void loadLogs()
  void loadStats()
  void loadModelStats()
  void loadChartData()
  if (activeTab.value === 'errors') void loadErrors()
}

const resetFilters = () => {
  const range = getLast24HoursRangeDates()
  startDate.value = range.start
  endDate.value = range.end
  filters.value = {
    start_date: range.start,
    end_date: range.end,
    request_type: undefined,
    native_compaction_v2: null,
    billing_type: null,
    billing_mode: null,
  }
  granularity.value = getGranularityForRange(range.start, range.end)
  applyFilters()
  if (activeTab.value === 'errors') {
    errorFilter.value = { model: '', category: '', api_key_id: null, status_code: null }
    applyErrorFilters()
  }
}

const onDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
  startDate.value = range.startDate
  endDate.value = range.endDate
  filters.value.start_date = range.startDate
  filters.value.end_date = range.endDate
  granularity.value = getGranularityForRange(range.startDate, range.endDate)
  applyFilters()
}

const handlePageChange = (page: number) => {
  pagination.page = page
  void loadLogs()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  pagination.page = 1
  void loadLogs()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  void loadLogs()
}

const handleIpGeoBatchFailed = () => {
  appStore.showError(t('usage.ipGeo.batchFailed'))
}

const getRequestTypeExportText = (log: UsageLog): string => {
  const requestType = resolveUsageRequestType(log)
  if (requestType === 'cyber') return 'Cyber'
  if (requestType === 'live') return 'Live'
  if (requestType === 'ws_v2') return 'WS'
  if (requestType === 'stream') return 'Stream'
  if (requestType === 'sync') return 'Sync'
  return 'Unknown'
}

const getDisplayBillingMode = (
  row: Pick<UsageLog, 'billing_mode' | 'image_count'> | null | undefined
): string | null | undefined => resolveDisplayBillingMode(row)

const escapeCSVValue = (value: unknown): string => {
  if (value == null) return ''
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (str === '-') return str
  if (/^[=+\-@\t\r]/.test(str)) return `"\'${escaped}"`
  if (/[,"\n\r]/.test(str)) return `"${escaped}"`
  return str
}

const EXPORT_PAGE_SIZE = 1000
const EXPORT_RATE_LIMIT_MAX_RETRIES = 3
const EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS = 60

// 导出逐页请求计入按用户的重查询限流；429 时按 Retry-After 等待后重试同一页。
const queryExportPage = async (params: UsageQueryParams) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await usageAPI.query(params)
    } catch (error: any) {
      if (error?.status !== 429 || attempt >= EXPORT_RATE_LIMIT_MAX_RETRIES) throw error
      const waitSeconds = Math.min(
        Math.max(error.retry_after_seconds ?? EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS, 1),
        EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS
      )
      appStore.showInfo(t('usage.exportRateLimited', { seconds: waitSeconds }))
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000))
    }
  }
}

const exportToCSV = async () => {
  if (pagination.total === 0) {
    appStore.showWarning(t('usage.noDataToExport'))
    return
  }
  exporting.value = true
  appStore.showInfo(t('usage.preparingExport'))
  try {
    const allLogs: UsageLog[] = []
    const exportParams = buildUsageListParams(1, EXPORT_PAGE_SIZE)
    const totalPages = Math.ceil(pagination.total / EXPORT_PAGE_SIZE)
    for (let page = 1; page <= totalPages; page++) {
      const response = await queryExportPage({ ...exportParams, page })
      allLogs.push(...response.items)
    }
    if (allLogs.length === 0) {
      appStore.showWarning(t('usage.noDataToExport'))
      return
    }
    const headers = [
      'Time',
      'API Key Name',
      'Model',
      'Reasoning Effort',
      'Inbound Endpoint',
      'IP Address',
      'Type',
      'Billing Mode',
      'Input Tokens',
      'Output Tokens',
      'Cache Read Tokens',
      'Cache Creation Tokens',
      'Rate Multiplier',
      'Billed Cost (CNY)',
      'Original Cost (CNY)',
      'First Token (ms)',
      'Duration (ms)',
    ]
    const rows = allLogs.map((log) => [
      log.created_at,
      log.api_key?.name || '',
      log.model,
      formatReasoningEffort(log.reasoning_effort),
      log.inbound_endpoint || '',
      log.ip_address || '',
      getRequestTypeExportText(log),
      getBillingModeLabel(getDisplayBillingMode(log), t),
      log.input_tokens,
      log.output_tokens,
      log.cache_read_tokens,
      log.cache_creation_tokens,
      log.rate_multiplier,
      cnyNumber(log.actual_cost, 8),
      cnyNumber(log.total_cost, 8),
      log.first_token_ms ?? '',
      log.duration_ms ?? '',
    ].map(escapeCSVValue))
    const csvContent = [
      headers.map(escapeCSVValue).join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n')
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `usage_${exportParams.start_date}_to_${exportParams.end_date}.csv`
    link.click()
    window.URL.revokeObjectURL(url)
    appStore.showSuccess(t('usage.exportSuccess'))
  } catch (error) {
    console.error('CSV Export failed:', error)
    appStore.showError(t('usage.exportFailed'))
  } finally {
    exporting.value = false
  }
}

const ALWAYS_VISIBLE = ['created_at']
const DEFAULT_HIDDEN_COLUMNS = ['reasoning_effort', 'endpoint', 'ip_address', 'group', 'stream', 'billing_mode', 'user_agent']
const HIDDEN_COLUMNS_KEY = 'user-usage-hidden-columns'

const allColumns = computed<Column[]>(() => [
  { key: 'model', label: t('usage.model'), sortable: true, mobileRole: 'title' as const },
  { key: 'api_key', label: t('usage.apiKeyFilter'), sortable: false, mobileRole: 'more' as const },
  { key: 'reasoning_effort', label: t('usage.reasoningEffort'), sortable: false, mobileRole: 'more' as const },
  { key: 'endpoint', label: t('usage.endpoint'), sortable: false, mobileRole: 'more' as const },
  { key: 'ip_address', label: 'IP', sortable: false, mobileRole: 'more' as const },
  { key: 'group', label: t('admin.usage.group'), sortable: false, mobileRole: 'more' as const },
  { key: 'stream', label: t('usage.type'), sortable: false, mobileRole: 'more' as const },
  { key: 'billing_mode', label: t('admin.usage.billingMode'), sortable: false, mobileRole: 'more' as const },
  { key: 'tokens', label: t('usage.tokens'), sortable: false, mobileRole: 'pair' as const, numeric: true },
  { key: 'cost', label: t('usage.cost'), sortable: false, mobileRole: 'corner' as const, numeric: true },
  { key: 'latency', label: t('usage.latency'), sortable: false, mobileRole: 'pair' as const, numeric: true },
  { key: 'created_at', label: t('usage.time'), sortable: true, mobileRole: 'lead' as const },
  { key: 'user_agent', label: t('usage.userAgent'), sortable: false, mobileRole: 'more' as const },
])

const hiddenColumns = reactive<Set<string>>(new Set())
const toggleableColumns = computed(() => allColumns.value.filter((col) => !ALWAYS_VISIBLE.includes(col.key)))
const visibleColumns = computed(() =>
  allColumns.value.filter((col) => ALWAYS_VISIBLE.includes(col.key) || !hiddenColumns.has(col.key))
)
const toggleColumn = (key: string) => {
  if (hiddenColumns.has(key)) hiddenColumns.delete(key)
  else hiddenColumns.add(key)
  localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
}
const loadSavedColumns = () => {
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    const values = saved ? JSON.parse(saved) as string[] : DEFAULT_HIDDEN_COLUMNS
    values.forEach((key) => hiddenColumns.add(key))
  } catch {
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
  }
}

// 错误请求 tab 独立列设置(机制同用量列设置,存储互不影响)
const ERR_ALWAYS_VISIBLE = ['status', 'created_at']
const ERR_DEFAULT_HIDDEN_COLUMNS = ['endpoint', 'client_ip', 'group', 'type', 'platform', 'user_agent']
const ERR_HIDDEN_COLUMNS_KEY = 'user-usage-error-hidden-columns'

// key 须与 UserErrorRequestsTable 的 allColumns 一致
const errAllColumns = computed<Column[]>(() => [
  { key: 'model', label: t('usage.errors.model') },
  { key: 'key_name', label: t('usage.errors.keyName') },
  { key: 'endpoint', label: t('usage.errors.endpoint') },
  { key: 'client_ip', label: 'IP' },
  { key: 'group', label: t('admin.usage.group') },
  { key: 'type', label: t('usage.type') },
  { key: 'platform', label: t('usage.errors.platform') },
  { key: 'category', label: t('usage.errors.category') },
  { key: 'status', label: t('usage.errors.status') },
  { key: 'message', label: t('usage.errors.message') },
  { key: 'created_at', label: t('usage.errors.time') },
  { key: 'user_agent', label: t('usage.userAgent') },
])

const errHiddenColumns = reactive<Set<string>>(new Set())
const errToggleableColumns = computed(() =>
  errAllColumns.value.filter((col) => !ERR_ALWAYS_VISIBLE.includes(col.key))
)
const errVisibleColumnKeys = computed(() =>
  errAllColumns.value
    .filter((col) => ERR_ALWAYS_VISIBLE.includes(col.key) || !errHiddenColumns.has(col.key))
    .map((col) => col.key)
)
const toggleErrColumn = (key: string) => {
  if (errHiddenColumns.has(key)) errHiddenColumns.delete(key)
  else errHiddenColumns.add(key)
  localStorage.setItem(ERR_HIDDEN_COLUMNS_KEY, JSON.stringify([...errHiddenColumns]))
}
const loadSavedErrColumns = () => {
  try {
    const saved = localStorage.getItem(ERR_HIDDEN_COLUMNS_KEY)
    const values = saved ? (JSON.parse(saved) as string[]) : ERR_DEFAULT_HIDDEN_COLUMNS
    values.forEach((key) => errHiddenColumns.add(key))
  } catch {
    ERR_DEFAULT_HIDDEN_COLUMNS.forEach((key) => errHiddenColumns.add(key))
  }
}

const loadApiKeys = async () => {
  const firstPage = await keysAPI.list(1, 100)
  const keys = [...firstPage.items]
  for (let page = 2; page <= firstPage.pages && keys.length > 0; page++) {
    const response = await keysAPI.list(page, 100)
    if (response.items.length === 0) break
    keys.push(...response.items)
  }
  return keys
}

const loadFilterOptions = async () => {
  try {
    const [keys, availableGroups] = await Promise.all([
      loadApiKeys(),
      userGroupsAPI.getAvailable(),
    ])
    apiKeys.value = keys
    groups.value = availableGroups
  } catch (error) {
    console.error('Failed to load usage filter options:', error)
  }
}

const resetErrorRows = () => {
  errorPage.value = 1
  if (activeTab.value === 'errors') {
    void loadErrors()
  } else {
    ++errorReqSeq
    errorLoading.value = false
    errorRows.value = []
    errorTotal.value = 0
  }
}

const loadErrors = async () => {
  const seq = ++errorReqSeq
  errorLoading.value = true
  errorFailed.value = false
  try {
    const resp = await usageAPI.listMyErrorRequests({
      page: errorPage.value,
      page_size: errorPageSize.value,
      start_date: startDate.value,
      end_date: endDate.value,
      model: (errorFilter.value.model ?? '').trim() || undefined,
      category: errorFilter.value.category || undefined,
      api_key_id: errorFilter.value.api_key_id ?? undefined,
      status_code: errorFilter.value.status_code ?? undefined,
      sort_by: errorSortBy.value,
      sort_order: errorSortOrder.value,
    })
    if (seq !== errorReqSeq) return
    errorRows.value = resp.items
    errorTotal.value = resp.total
  } catch (error) {
    if (seq !== errorReqSeq) return
    errorRows.value = []
    errorTotal.value = 0
    errorFailed.value = true
    console.error('[UsageView] loadErrors failed:', error)
  } finally {
    if (seq === errorReqSeq) errorLoading.value = false
  }
}

const onErrorSort = (sortBy: string, sortOrder: 'asc' | 'desc') => {
  errorSortBy.value = sortBy
  errorSortOrder.value = sortOrder
  errorPage.value = 1
  void loadErrors()
}

const onErrorPage = (page: number) => {
  errorPage.value = page
  void loadErrors()
}

const onErrorPageSize = (pageSize: number) => {
  errorPageSize.value = pageSize
  errorPage.value = 1
  void loadErrors()
}

const switchTab = (tab: 'usage' | 'errors' | 'charts') => {
  if (activeTab.value === tab) return
  activeTab.value = tab
  if (tab === 'errors' && !errorLoading.value && errorRows.value.length === 0) void loadErrors()
}

onMounted(() => {
  loadSavedColumns()
  loadSavedErrColumns()
  void loadFilterOptions()
  refreshData()
})

onUnmounted(() => {
  ++errorReqSeq
  abortController?.abort()
})
</script>

<style scoped>
/* What went wrong stands in the summary's own height: two rows of figures, four on a phone. */
:root body .usage-figures-state:not(#ag) { min-height: 211px; }
@media (max-width: 767px) { :root body .usage-figures-state:not(#ag) { min-height: 325px; } }
</style>
