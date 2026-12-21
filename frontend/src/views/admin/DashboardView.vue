<template>
  <AppLayout>
    <div class="space-y-6">
      <!-- Loading State -->
      <PageLoading v-if="loading" />

      <template v-else-if="stats">
        <!-- Row 1: Core Stats -->
        <DashboardStatGrid>
          <!-- Total API Keys -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.apiKeys') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="stats.total_api_keys" />
                </p>
                <p class="text-xs text-green-600 dark:text-green-400">
                  <GlitchValue :value="stats.active_api_keys" /> {{ t('common.active') }}
                </p>
              </div>
            </div>
          </div>

          <!-- Service Accounts -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.accounts') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="stats.total_accounts" />
                </p>
                <p class="text-xs">
                  <span class="text-green-600 dark:text-green-400"
                    ><GlitchValue :value="stats.normal_accounts" /> {{ t('common.active') }}</span
                  >
                  <span v-if="stats.error_accounts > 0" class="ml-1 text-red-500"
                    ><GlitchValue :value="stats.error_accounts" /> {{ t('common.error') }}</span
                  >
                </p>
              </div>
            </div>
          </div>

          <!-- Today Requests -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.todayRequests') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="stats.today_requests" />
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  {{ t('common.total') }}: <GlitchValue :value="formatNumber(stats.total_requests)" />
                </p>
              </div>
            </div>
          </div>

          <!-- New Users Today -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.users') }}
                </p>
                <p class="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  +<GlitchValue :value="stats.today_new_users" />
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  {{ t('common.total') }}: <GlitchValue :value="formatNumber(stats.total_users)" />
                </p>
              </div>
            </div>
          </div>
        </DashboardStatGrid>

        <!-- Row 2: Token Stats -->
        <DashboardStatGrid>
          <!-- Today Tokens -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.todayTokens') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="formatTokens(stats.today_tokens)" />
                </p>
                <p class="text-xs">
                  <span
                    class="text-green-600 dark:text-green-400"
                    :title="t('admin.dashboard.actual')"
                    >¥<GlitchValue :value="formatCost(stats.today_actual_cost)" /></span
                  >
                  <span class="text-gray-400 dark:text-gray-500"> / </span>
                  <span
                    class="text-orange-500 dark:text-orange-400"
                    :title="t('admin.dashboard.accountCost')"
                    >¥<GlitchValue :value="formatCost(stats.today_account_cost)" /></span
                  >
                  <span class="text-gray-400 dark:text-gray-500"> / </span>
                  <span
                    class="text-gray-400 dark:text-gray-500"
                    :title="t('admin.dashboard.standard')"
                    >¥<GlitchValue :value="formatCost(stats.today_cost)" /></span
                  >
                </p>
              </div>
            </div>
          </div>

          <!-- Total Tokens -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.totalTokens') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="formatTokens(stats.total_tokens)" />
                </p>
                <p class="text-xs">
                  <span
                    class="text-green-600 dark:text-green-400"
                    :title="t('admin.dashboard.actual')"
                    >¥<GlitchValue :value="formatCost(stats.total_actual_cost)" /></span
                  >
                  <span class="text-gray-400 dark:text-gray-500"> / </span>
                  <span
                    class="text-orange-500 dark:text-orange-400"
                    :title="t('admin.dashboard.accountCost')"
                    >¥<GlitchValue :value="formatCost(stats.total_account_cost)" /></span
                  >
                  <span class="text-gray-400 dark:text-gray-500"> / </span>
                  <span
                    class="text-gray-400 dark:text-gray-500"
                    :title="t('admin.dashboard.standard')"
                    >¥<GlitchValue :value="formatCost(stats.total_cost)" /></span
                  >
                </p>
              </div>
            </div>
          </div>

          <!-- Performance (RPM/TPM) -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div class="flex-1">
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.performance') }}
                </p>
                <div class="flex items-baseline gap-2">
                  <p class="text-xl font-bold text-gray-900 dark:text-white">
                    <GlitchValue :value="formatTokens(stats.rpm)" />
                  </p>
                  <span class="text-xs text-gray-500 dark:text-gray-400">RPM</span>
                </div>
                <div class="flex items-baseline gap-2">
                  <p class="text-sm font-semibold text-violet-600 dark:text-violet-400">
                    <GlitchValue :value="formatTokens(stats.tpm)" />
                  </p>
                  <span class="text-xs text-gray-500 dark:text-gray-400">TPM</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Avg Response Time -->
          <div class="card p-4">
            <div class="flex items-center gap-3">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {{ t('admin.dashboard.avgResponse') }}
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">
                  <GlitchValue :value="formatDuration(stats.average_duration_ms)" />
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  <GlitchValue :value="stats.active_users" /> {{ t('admin.dashboard.activeUsers') }}
                </p>
              </div>
            </div>
          </div>
        </DashboardStatGrid>

        <!-- Quick actions: whole rows of the pages this console can open (components/admin/dashboard). -->
        <AdminQuickActions />

        <!-- Charts Section -->
        <!-- One time group: Token 使用趋势 and 最近使用 share axis gutters and a linked hover line, so a time reads
             straight down both charts (owner, 5 December; utils/chartTheme.ts). -->
        <div class="ag-dashboard-charts grid grid-cols-1" data-ag-time-group="admin-trends" data-ag-time-gutter="56">
          <!-- One toolbar drives every chart below: range, bucket size, refresh. -->
          <div class="card ag-chart-toolbar" role="group" :aria-label="t('admin.dashboard.chartControls')">
            <DateRangePicker
              v-model:start-date="startDate"
              v-model:end-date="endDate"
              @change="onDateRangeChange"
            />
            <div class="ag-segmented" role="group" :aria-label="t('admin.dashboard.granularity')">
              <button
                v-for="option in (['hour', 'day'] as const)"
                :key="option"
                type="button"
                :aria-pressed="granularity === option"
                @click="setGranularity(option)"
              >
                {{ t(option === 'hour' ? 'admin.dashboard.hour' : 'admin.dashboard.day') }}
              </button>
            </div>
            <!-- Refresh, and beside it a quiet clock that keeps the dashboard current in the background (owner, 6 December:
                 "seamless hidden auto refresh … a clock icon … nothing too obvious"). Refreshes never blank a chart or a
                 figure: the figures flip in place and the lines move to their new values. -->
            <div class="ag-chart-toolbar-refresh ag-dashboard-refresh">
              <button
                type="button"
                class="ag-auto-refresh-toggle"
                data-testid="dashboard-auto-refresh"
                :aria-pressed="autoRefresh"
                :title="autoRefresh ? t('admin.dashboard.autoRefreshOn', { seconds: AUTO_REFRESH_SECONDS }) : t('admin.dashboard.autoRefreshOff')"
                :aria-label="autoRefresh ? t('admin.dashboard.autoRefreshOn', { seconds: AUTO_REFRESH_SECONDS }) : t('admin.dashboard.autoRefreshOff')"
                @click="toggleAutoRefresh"
              >
                <Icon name="clock" size="sm" aria-hidden="true" />
              </button>
              <RefreshButton size="md" :loading="chartsBusy" :disabled="chartsBusy" @refresh="loadDashboardStats" />
            </div>
          </div>

          <TokenUsageTrend
            data-testid="dashboard-token-trend"
            aside
            hide-y-axis-title
            :trend-data="trendData"
            :labels="dashboardChartLabels"
            :loading="chartsLoading"
          />

          <!-- Up to 24 users: chart and ranked list share the width 61.8 / 38.2 (components/admin/dashboard). -->
          <AdminUserTrendPanel
            :points="userTrend"
            :labels="dashboardChartLabels"
            :metric="userTrendMetric"
            :data-metric="userTrendDataMetric"
            :loading="userTrendLoading"
            :refreshing="userTrendRefreshing"
            :limit="selectedUserLimit"
            :active-users="activeUsers"
            @update:metric="setUserTrendMetric"
          />

          <!-- The trends are read most, so they come first; the model table closes the page (owner, 6 December). -->
          <ModelDistributionChart
            data-testid="dashboard-model-distribution"
            full-width
            :model-stats="modelStats"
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
            @ranking-click="goToUserUsage"
          />

        </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import PageLoading from '@/components/common/PageLoading.vue'
import { cnyCost } from '@/utils/currency'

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
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import AdminQuickActions from '@/components/admin/dashboard/AdminQuickActions.vue'
import AdminUserTrendPanel from '@/components/admin/dashboard/AdminUserTrendPanel.vue'
import Icon from '@/components/icons/Icon.vue'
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

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const formatNumber = (value: number | null | undefined): string => {
  return toFiniteNumber(value).toLocaleString()
}

const formatCost = (value: number | null | undefined): string => {
  return cnyCost(value)
}

const formatDuration = (ms: number): string => {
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
      include_group_stats: false,
      include_users_trend: false
    })
    if (currentSeq !== chartLoadSeq) return
    if (includeStats && response.stats) {
      stats.value = response.stats
    }
    trendData.value = response.trend || []
    modelStats.value = response.models || []
  } catch (error) {
    if (currentSeq !== chartLoadSeq) return
    if (!background) {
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

const toggleAutoRefresh = () => {
  autoRefresh.value = !autoRefresh.value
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

<style scoped>
/* Full-width charts are double golden rectangles (2.618 : 1); the split user chart is one golden rectangle. */
.ag-dashboard-charts :deep(.ag-token-canvas) {
  height: auto;
  aspect-ratio: 2.618 / 1;
  min-height: 240px;
  max-height: 480px;
}
</style>
