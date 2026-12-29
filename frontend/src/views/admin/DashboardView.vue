<template>
  <AppLayout>
    <div class="ag-set">
      <PageLoading v-if="loading" />

      <template v-else-if="stats">
        <!-- Eight rooms, three lines each: the name, the figure, what it is out of. A cost is short here; it opens the
             bill, the cost and the standard price in full, today's from the figure and the total's from the line under it.
             Every page these numbers lead to is in the sidebar and under Ctrl K. -->
        <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" data-testid="dashboard-figures">
          <div v-for="item in figures" :key="item.key" :data-figure="item.key">
            <dt>{{ item.label }}</dt>
            <dd><ExactFigure :lines="item.exact?.today"><GlitchValue :value="item.value" /></ExactFigure></dd>
            <dd class="ag-figure-note"><ExactFigure :lines="item.exact?.total"><GlitchValue :value="item.note" /></ExactFigure> <strong v-if="item.alert" class="badge badge-danger">{{ item.alert }}</strong></dd>
          </div>
        </dl>

        <!-- One title card drives every chart below: the period at its left, the refresh at its right, as on the account page.
             A refresh never blanks a chart or a figure (owner, 6 December: "seamless hidden auto refresh … nothing too obvious").
             The title and what it names are one part: the two trends of one time share a frame, the table has its own. -->
        <section class="ag-part" data-testid="dashboard-usage" :aria-label="t('accountInsights.view.usage')">
          <header class="ag-title-card" data-testid="dashboard-chart-controls">
            <div class="ag-title-side">
              <DateRangePicker class="ag-fill" v-model:start-date="startDate" v-model:end-date="endDate" @change="onDateRangeChange" />
            </div>
            <h2>{{ t('accountInsights.view.usage') }}</h2>
            <div class="ag-title-side">
              <UserDashboardRefreshControl
                :seconds="autoRefresh ? AUTO_REFRESH_SECONDS : 0"
                :offers="[0, AUTO_REFRESH_SECONDS]"
                data-testid="dashboard-auto-refresh"
                :data-value="autoRefresh ? AUTO_REFRESH_SECONDS : 0"
                @update:seconds="setAutoRefresh($event > 0)"
              >
                <template #action><RefreshButton size="md" :loading="chartsBusy" :disabled="chartsBusy" @refresh="loadDashboardStats" /></template>
              </UserDashboardRefreshControl>
            </div>
          </header>

          <div class="ag-sections">
            <!-- One time group: Token 使用趋势 and 最近使用 share axis gutters and a linked hover line, so a time reads
                 straight down both charts (owner, 5 December; utils/chartTheme.ts). The bucket is theirs, so its choice stands
                 on the first of them. -->
            <div class="ag-dashboard-charts ag-rooms" style="--ag-rooms: 1" data-ag-time-group="admin-trends" data-ag-time-gutter="56">
              <TokenUsageTrend
                data-testid="dashboard-token-trend"
                hide-y-axis-title
                :trend-data="trendData"
                :labels="dashboardChartLabels"
                :loading="chartsLoading"
              >
                <template #right>
                  <Select
                    class="ag-fill"
                    :model-value="granularity"
                    :options="(['hour', 'day'] as const).map((value) => ({ value, label: t(value === 'hour' ? 'admin.dashboard.hour' : 'admin.dashboard.day') }))"
                    :searchable="false"
                    :aria-label="t('admin.dashboard.granularity')"
                    @update:model-value="setGranularity($event as 'hour' | 'day')"
                  />
                </template>
              </TokenUsageTrend>

              <!-- Up to 24 users: the chart and its ranked list are halves (components/admin/dashboard). -->
              <AdminUserTrendPanel
                :points="userTrend"
                :labels="dashboardChartLabels"
                :metric="userTrendMetric"
                :data-metric="userTrendDataMetric"
                :loading="userTrendLoading"
                :refreshing="userTrendRefreshing"
                :active-users="activeUsers"
                @update:metric="setUserTrendMetric"
              />
            </div>

            <!-- The trends are read most, so they come first; the model table closes the page (owner, 6 December). -->
            <ModelDistributionChart
              data-testid="dashboard-model-distribution"
              :model-stats="modelStats"
              :source="modelSource"
              :show-source-toggle="true"
              :enable-ranking-view="true"
              :ranking-items="rankingItems"
              :ranking-total-actual-cost="rankingTotalActualCost"
              :ranking-total-requests="rankingTotalRequests"
              :ranking-total-tokens="rankingTotalTokens"
              :loading="chartsLoading"
              :ranking-loading="rankingLoading"
              :ranking-error="rankingError"
              :start-date="startDate"
              :end-date="endDate"
              @update:source="setModelSource"
              @ranking-click="goToUserUsage"
            />
          </div>
        </section>
      </template>

      <!-- Nothing came back: the page says so and asks again. -->
      <EmptyState v-else role="alert" retry :title="t('admin.dashboard.failedToLoad')" @retry="loadDashboardStats" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import Select from '@/components/common/Select.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import { cnyCost, formatCny } from '@/utils/currency'

import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'

const { t } = useI18n()
import { adminAPI } from '@/api/admin'
import type {
  DashboardStats,
  TrendDataPoint,
  ModelStat,
  UserUsageTrendPoint,
  UserSpendingRankingItem
} from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import AdminUserTrendPanel from '@/components/admin/dashboard/AdminUserTrendPanel.vue'
import ExactFigure from '@/components/admin/usage/ExactFigure.vue'
import UserDashboardRefreshControl from '@/components/user/dashboard/core/UserDashboardRefreshControl.vue'
import { useActiveUsers } from '@/composables/useActiveUsers'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'

const appStore = useAppStore()
const router = useRouter()
const { refreshBatchImageAccess } = useBatchImageAccess()
const stats = ref<DashboardStats | null>(null)
const loading = ref(false)
/** True only while there is nothing to show yet; a refresh keeps the current charts on screen. */
const chartsLoading = ref(false)
/** Any chart load in flight (the refresh button's spinner). */
const chartsBusy = ref(false)
const userTrendLoading = ref(false)
const userTrendRefreshing = ref(false)
const rankingLoading = ref(false)
const rankingError = ref(false)

// Chart data
const trendData = ref<TrendDataPoint[]>([])
const modelStats = ref<ModelStat[]>([])
/** The table counts by the model that really answered: under the name that was asked for, a mapped request hides it. */
const modelSource = ref<'requested' | 'upstream' | 'mapping'>('upstream')
let modelLoadSeq = 0
const userTrend = ref<UserUsageTrendPoint[]>([])
const userTrendMetric = ref<'tokens' | 'actual_cost'>('tokens')
const userTrendDataMetric = ref<'tokens' | 'actual_cost'>('tokens')
const rankingItems = ref<UserSpendingRankingItem[]>([])
const rankingTotalActualCost = ref(0)
const rankingTotalRequests = ref(0)
const rankingTotalTokens = ref(0)
let chartLoadSeq = 0
let usersTrendLoadSeq = 0
let rankingLoadSeq = 0
const rankingLimit = 12
const selectedUserLimit = 24
// Background refresh, on unless the administrator turns it off; remembered per browser.
const AUTO_REFRESH_SECONDS = 30
const AUTO_REFRESH_KEY = 'ag.admin.dashboard.autoRefresh'
const readAutoRefresh = (): boolean => {
  try {
    return localStorage.getItem(AUTO_REFRESH_KEY) !== 'off'
  } catch {
    return true
  }
}
const autoRefresh = ref(readAutoRefresh())
let autoRefreshTimer: number | undefined
const { active: activeUsers, refresh: refreshActiveUsers } = useActiveUsers()
let activeUserTrendRequest: Promise<void> | null = null

// Helper function to format date in local timezone
const formatLocalDate = (date: Date): string => {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const getLast24HoursRangeDates = (): { start: string; end: string } => {
  const end = new Date()
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000)
  return {
    start: formatLocalDate(start),
    end: formatLocalDate(end)
  }
}

// Date range
const granularity = ref<'day' | 'hour'>('hour')
const defaultRange = getLast24HoursRangeDates()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)

const setGranularity = (value: 'day' | 'hour') => {
  if (granularity.value === value) return
  granularity.value = value
  void loadChartData()
}

// Both dashboard charts use the same server-provided buckets so each timestamp
// can be compared directly across token and user activity series.
const dashboardChartLabels = computed(() => {
  if (trendData.value.length) {
    return trendData.value.map((point) => point.date)
  }

  return Array.from(new Set(userTrend.value.map((point) => point.date))).sort()
})

// Format helpers
const formatTokens = (value: number | undefined): string => {
  if (value === undefined || value === null) return '0'
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const formatNumber = (value: number | null | undefined, signed = false): string => {
  const count = Number(value)
  if (value == null || !Number.isFinite(count)) return '—'
  return signed ? count.toLocaleString(undefined, { signDisplay: 'exceptZero' }) : count.toLocaleString()
}

function money(value: number | null | undefined): string {
  const amount = value == null ? '-' : cnyCost(value)
  return amount === '-' ? '—' : `¥${amount}`
}
/** A cost that is shortened on the page, in full. */
const moneyInFull = (value: number | null | undefined) => (/[KMBT]$/.test(money(value)) ? formatCny(value) : money(value))
const figures = computed(() => {
  const data = stats.value
  if (!data) return []
  const total = (value: string) => `${t('common.total')} ${value}`
  const costs = (key: 'today' | 'total') => [
    { label: t('admin.dashboard.actual'), value: moneyInFull(data[`${key}_actual_cost`]) },
    { label: t('admin.dashboard.accountCost'), value: moneyInFull(data[`${key}_account_cost`]) },
    { label: t('admin.dashboard.standard'), value: moneyInFull(data[`${key}_cost`]) },
    // The money here is what customers paid from their balance; requests and tokens count everybody.
    { label: t('admin.dashboard.leftOut'), value: t('admin.dashboard.leftOutBoth') },
  ]
  return [
    { key: 'requests', label: t('admin.dashboard.todayRequests'), value: formatNumber(data.today_requests), note: total(formatNumber(data.total_requests)) },
    { key: 'tokens', label: t('admin.dashboard.todayTokens'), value: formatTokens(data.today_tokens), note: total(formatTokens(data.total_tokens)) },
    { key: 'cost', label: t('admin.dashboard.todayCost'), value: money(data.today_actual_cost), note: total(money(data.total_actual_cost)), exact: { today: costs('today'), total: costs('total') } },
    { key: 'response', label: t('admin.dashboard.avgResponse'), value: formatDuration(data.average_duration_ms), note: `${formatNumber(data.active_users)} ${t('admin.dashboard.activeUsers')}` },
    { key: 'users', label: t('admin.dashboard.users'), value: formatNumber(data.today_new_users, true), note: total(formatNumber(data.total_users)) },
    { key: 'accounts', label: t('admin.dashboard.accounts'), value: formatNumber(data.total_accounts), note: `${formatNumber(data.normal_accounts)} ${t('common.active')}`, alert: data.error_accounts > 0 ? `${formatNumber(data.error_accounts)} ${t('common.error')}` : undefined },
    { key: 'keys', label: t('admin.dashboard.apiKeys'), value: formatNumber(data.total_api_keys), note: `${formatNumber(data.active_api_keys)} ${t('common.active')}` },
    { key: 'rate', label: 'RPM', value: formatTokens(data.rpm), note: `TPM ${formatTokens(data.tpm)}` },
  ]
})

const formatDuration = (ms: number): string => {
  if (!Number.isFinite(ms)) return '—'
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`
  }
  return `${Math.round(ms)}ms`
}

const goToUserUsage = (item: UserSpendingRankingItem) => {
  void router.push({
    path: '/admin/usage',
    query: {
      user_id: String(item.user_id),
      start_date: startDate.value,
      end_date: endDate.value
    }
  })
}

// Date range change handler
const onDateRangeChange = (range: {
  startDate: string
  endDate: string
  preset: string | null
}) => {
  // Auto-select granularity based on date range
  const start = new Date(range.startDate)
  const end = new Date(range.endDate)
  const daysDiff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))

  // If range is 1 day, use hourly granularity
  if (daysDiff <= 1) {
    granularity.value = 'hour'
  } else {
    granularity.value = 'day'
  }

  loadChartData()
}

// Load data
const loadDashboardSnapshot = async (includeStats: boolean, background = false) => {
  const currentSeq = ++chartLoadSeq
  const source = modelSource.value
  if (includeStats && !stats.value) {
    loading.value = true
  }
  if (!background && !trendData.value.length && !modelStats.value.length) {
    chartsLoading.value = true
  }
  chartsBusy.value = true
  try {
    const response = await adminAPI.dashboard.getSnapshotV2({
      start_date: startDate.value,
      end_date: endDate.value,
      granularity: granularity.value,
      include_stats: includeStats,
      include_trend: true,
      include_model_stats: true,
      model_source: source,
      include_group_stats: false,
      include_users_trend: false
    })
    if (currentSeq !== chartLoadSeq) return
    if (includeStats && response.stats) {
      stats.value = response.stats
    }
    trendData.value = response.trend || []
    // The basis may have been changed while this was under way; then its own answer counts.
    if (source === modelSource.value) {
      modelLoadSeq++
      modelStats.value = response.models || []
    }
  } catch (error) {
    if (currentSeq !== chartLoadSeq) return
    // With nothing on screen the page itself says so.
    if (!background && stats.value) {
      appStore.showError(t('admin.dashboard.failedToLoad'))
    }
    console.error('Error loading dashboard snapshot:', error)
  } finally {
    if (currentSeq === chartLoadSeq) {
      loading.value = false
      chartsLoading.value = false
      chartsBusy.value = false
    }
  }
}

/** The models by another name; the rows on screen stay until the new ones are there. */
const setModelSource = async (source: typeof modelSource.value) => {
  if (modelSource.value === source) return
  modelSource.value = source
  const currentSeq = ++modelLoadSeq
  try {
    const response = await adminAPI.dashboard.getModelStats({ start_date: startDate.value, end_date: endDate.value, model_source: source })
    if (currentSeq === modelLoadSeq) modelStats.value = response.models || []
  } catch (error) {
    if (currentSeq !== modelLoadSeq) return
    appStore.showError(t('admin.dashboard.failedToLoad'))
    console.error('Error loading model statistics:', error)
  }
}

const setUserTrendMetric = (metric: 'tokens' | 'actual_cost') => {
  if (userTrendMetric.value === metric) return
  userTrendMetric.value = metric
  void loadUsersTrend(true)
}

const loadUsersTrend = (force = false): Promise<void> => {
  if (activeUserTrendRequest && !force) {
    return activeUserTrendRequest
  }

  const currentSeq = ++usersTrendLoadSeq
  const requestedMetric = userTrendMetric.value
  const hasExistingData = userTrend.value.length > 0
  userTrendLoading.value = !hasExistingData
  userTrendRefreshing.value = hasExistingData

  const request = (async () => {
    try {
      const response = await adminAPI.dashboard.getUserUsageTrend({
        start_date: startDate.value,
        end_date: endDate.value,
        granularity: granularity.value,
        limit: selectedUserLimit,
        metric: requestedMetric
      })
      if (currentSeq !== usersTrendLoadSeq) return
      userTrend.value = response.trend || []
      userTrendDataMetric.value = requestedMetric
    } catch (error) {
      if (currentSeq !== usersTrendLoadSeq) return
      console.error('Error loading users trend:', error)
    } finally {
      if (currentSeq === usersTrendLoadSeq) {
        userTrendLoading.value = false
        userTrendRefreshing.value = false
      }
    }
  })()

  activeUserTrendRequest = request
  void request.finally(() => {
    if (activeUserTrendRequest === request) {
      activeUserTrendRequest = null
    }
  })
  return request
}

const loadUserSpendingRanking = async () => {
  const currentSeq = ++rankingLoadSeq
  // Only the first load shows a loading state; later loads replace the ranking in place.
  rankingLoading.value = !rankingItems.value.length
  rankingError.value = false
  try {
    const response = await adminAPI.dashboard.getUserSpendingRanking({
      start_date: startDate.value,
      end_date: endDate.value,
      limit: rankingLimit
    })
    if (currentSeq !== rankingLoadSeq) return
    rankingItems.value = response.ranking || []
    rankingTotalActualCost.value = response.total_actual_cost || 0
    rankingTotalRequests.value = response.total_requests || 0
    rankingTotalTokens.value = response.total_tokens || 0
  } catch (error) {
    if (currentSeq !== rankingLoadSeq) return
    console.error('Error loading user spending ranking:', error)
    rankingItems.value = []
    rankingTotalActualCost.value = 0
    rankingTotalRequests.value = 0
    rankingTotalTokens.value = 0
    rankingError.value = true
  } finally {
    if (currentSeq === rankingLoadSeq) {
      rankingLoading.value = false
    }
  }
}

const loadDashboardStats = async () => {
  await Promise.all([
    loadDashboardSnapshot(true),
    loadUsersTrend(),
    loadUserSpendingRanking()
  ])
}

const loadChartData = async () => {
  await Promise.all([
    loadDashboardSnapshot(false),
    loadUsersTrend(true),
    loadUserSpendingRanking()
  ])
}

// The quiet refresh: figures, charts, ranking and who is active, with no loading state anywhere.
const refreshQuietly = () => {
  if (document.hidden || chartsBusy.value) return
  void Promise.all([
    loadDashboardSnapshot(true, true),
    loadUsersTrend(),
    loadUserSpendingRanking(),
    refreshActiveUsers()
  ])
}

const scheduleAutoRefresh = () => {
  if (autoRefreshTimer !== undefined) window.clearInterval(autoRefreshTimer)
  autoRefreshTimer = autoRefresh.value ? window.setInterval(refreshQuietly, AUTO_REFRESH_SECONDS * 1000) : undefined
}

const setAutoRefresh = (on: boolean) => {
  if (autoRefresh.value === on) return
  autoRefresh.value = on
  try {
    localStorage.setItem(AUTO_REFRESH_KEY, autoRefresh.value ? 'on' : 'off')
  } catch {
    // Not remembered in this browser; the choice still holds for this visit.
  }
  scheduleAutoRefresh()
  if (autoRefresh.value) refreshQuietly()
}

// Back on the tab after a while: catch up at once instead of waiting for the next tick.
const onVisibilityChange = () => {
  if (!document.hidden && autoRefresh.value) refreshQuietly()
}

onMounted(() => {
  void refreshBatchImageAccess()
  loadDashboardStats()
  scheduleAutoRefresh()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  if (autoRefreshTimer !== undefined) window.clearInterval(autoRefreshTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>
