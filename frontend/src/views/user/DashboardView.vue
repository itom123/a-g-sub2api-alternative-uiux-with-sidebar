<template>
  <AppLayout>
    <div class="account-usage-page space-y-6" data-testid="account-usage-page" :aria-busy="loading">
      <div v-if="error && snapshot" role="status" aria-live="polite" class="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
        {{ t('accountInsights.refreshFailed') }} — {{ t('accountInsights.staleNotice', { start: snapshot.range.startDate, end: snapshot.range.endDate }) }}
        <span v-if="lastGoodAt"> {{ t('accountInsights.lastGoodAt', { time: formatDateTime(lastGoodAt) }) }}</span>
      </div>
      <div v-else-if="error" role="alert" class="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
        {{ t('accountInsights.loadFailed') }} <button type="button" class="ml-2 underline" @click="refreshAll(true)">{{ t('accountInsights.common.retry') }}</button>
      </div>

      <UserDashboardStats
          ref="stats"
          :profile="snapshot?.profile || null"
          :dashboard-stats="snapshot?.dashboardStats"
          :range-stats="snapshot?.rangeStats"
          :rolling30="snapshot?.rolling30"
          :wallet="snapshot?.wallet"
          :active-now="snapshot?.activeNow"
          :quotas="snapshot?.quotas"
          :health="snapshot?.health"
          :low-balance="snapshot?.lowBalance"
          :range="snapshot?.range ?? null"
        >
          <template #date-control><UserDashboardDatePresets :range="range" :applied-range="snapshot?.range" @update:range="setRange" /></template>
          <template #refresh-control>
            <UserDashboardRefreshControl :seconds="refreshControlSeconds" :countdown="countdown" :hidden="documentHidden" @update:seconds="setRefreshInterval">
              <template #action>
                <RefreshButton
                  :loading="loading"
                  :countdown="refreshSeconds > 0 ? countdown : null"
                  :interval="refreshSeconds"
                  :paused="documentHidden"
                  :label="t('accountInsights.refresh')"
                  @refresh="refreshAll(true)"
                />
              </template>
            </UserDashboardRefreshControl>
          </template>
          <template #after-overview><UserDashboardSubscriptions :pulse="subscriptionPulse" /></template>
        </UserDashboardStats>
      <template v-if="snapshot">
        <UserDashboardSpendExplorer
          :keys="snapshot.keyRows"
          :models="snapshot.models"
          :groups="snapshot.groups"
          :range-stats="snapshot.rangeStats"
          :loading="sectionLoading"
          @select-key="openKeyFromExplorer"
        />
        <UserDashboardCharts
          :loading="sectionLoading"
          :range="snapshot.range"
          :trend="snapshot.trend"
          :models="snapshot.models"
          :groups="snapshot.groups"
          :range-stats="snapshot.rangeStats"
        />
        <UserDashboardKeyRanking
          :rows="snapshot.keyRows"
          :sort-key="keySort"
          :sort-order="keyOrder"
          :loading="keyLoading"
          :selected-key-id="selectedKeyId"
          :unavailable="snapshot.keyActivityUnavailable"
          @select-key="openKeyDrilldown"
          @sort-change="setKeySort"
          @export-csv="exportCsv"
        />
        <UserDashboardKeyDrilldown
          v-if="selectedKeyId !== null"
          :key-info="selectedKeyInfo"
          :daily="keyDrilldown.daily"
          :models="keyDrilldown.models"
          :loading="keyDrilldown.loading"
          :daily-loading="keyDrilldown.dailyLoading"
          :models-loading="keyDrilldown.modelsLoading"
          :daily-error="keyDrilldown.dailyError"
          :models-error="keyDrilldown.modelsError"
          @close="closeKeyDrilldown"
        />
        <!-- Golden section, on the same columns as the overview and charts: how steady use has been (61.8%) beside
             what is happening now (38.2%). -->
        <div class="account-activity-split">
          <UserDashboardConsistency :summary="snapshot.consistency" :loading="rollingLoading" />
          <UserDashboardActiveNow
            :windows="snapshot.activeNow"
            :selected-window="activeWindow"
            :loading="activeNowLoading"
            :unavailable="snapshot.keyActivityUnavailable"
            @update:selected-window="activeWindow = $event"
          />
        </div>
        <div>
          <div data-testid="account-errors-row">
            <UserDashboardErrors
              :items="snapshot.errors"
              :loading="errorsLoading"
              :unavailable="errorsUnavailable"
              @select-error="openErrorDetail"
            />
          </div>
        </div>
        <section
          v-if="errorDetailLoading || errorDetail || errorDetailError"
          class="card relative p-4"
          data-testid="account-error-detail"
          aria-live="polite"
        >
          <div class="mb-4 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">{{ t('accountInsights.errors.detailTitle') }}</h3>
            <button type="button" class="btn btn-secondary btn-sm" @click="closeErrorDetail">{{ t('accountInsights.common.close') }}</button>
          </div>
          <p v-if="errorDetailLoading" class="text-sm text-gray-500 dark:text-gray-400">{{ t('accountInsights.common.loading') }}</p>
          <p v-else-if="errorDetailError" role="alert" class="text-sm text-red-700 dark:text-red-300">{{ t('accountInsights.errors.loadFailed') }}</p>
          <div v-else-if="errorDetail" class="space-y-4 text-sm">
            <dl class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.status') }}</dt><dd class="mt-0.5 text-gray-900 dark:text-white">{{ errorDetail.status_code || '-' }}</dd></div>
              <div><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.category') }}</dt><dd class="mt-0.5 break-words text-gray-900 dark:text-white">{{ errorDetail.category || '-' }}</dd></div>
              <div><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.endpoint') }}</dt><dd class="mt-0.5 break-all text-gray-900 dark:text-white">{{ errorDetail.inbound_endpoint || '-' }}</dd></div>
              <div><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.model') }}</dt><dd class="mt-0.5 break-words text-gray-900 dark:text-white">{{ errorDetail.model || '-' }}</dd></div>
              <div class="sm:col-span-2"><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.message') }}</dt><dd class="mt-0.5 break-words text-gray-900 dark:text-white">{{ errorDetail.message || '-' }}</dd></div>
              <div v-if="errorDetail.upstream_status_code != null"><dt class="font-medium text-gray-500 dark:text-gray-400">{{ t('accountInsights.errors.upstreamStatus') }}</dt><dd class="mt-0.5 text-gray-900 dark:text-white">{{ errorDetail.upstream_status_code }}</dd></div>
            </dl>
            <div v-if="errorDetail.error_body" class="border-t border-gray-200 pt-3 dark:border-dark-700">
              <button type="button" class="text-sm font-medium text-primary-600 underline dark:text-primary-400" data-testid="account-error-body-toggle" @click="errorDetailBodyVisible = !errorDetailBodyVisible">
                {{ errorDetailBodyVisible ? t('accountInsights.errors.hideBody') : t('accountInsights.errors.showBody') }}
              </button>
              <pre v-if="errorDetailBodyVisible" data-testid="account-error-body" class="mt-2 max-h-[40vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-800 dark:border-dark-700 dark:bg-dark-900 dark:text-dark-200">{{ errorDetail.error_body }}</pre>
            </div>
          </div>
        </section>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { usageAPI, type UserDashboardStats as DashboardStats } from '@/api/usage'
import { getProfile, getMyPlatformQuotas } from '@/api/user'
import redeemAPI from '@/api/redeem'
import { spendPulse, type DaySpend, type TopUp } from '@/components/user/dashboard/core/runwayModel'
import { accountBalanceNotice, balanceWarningThreshold } from '@/utils/serviceNotices'
import { formatDateTime } from '@/utils/format'
import AppLayout from '@/components/layout/AppLayout.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import UserDashboardStats from '@/components/user/dashboard/UserDashboardStats.vue'
import UserDashboardSubscriptions from '@/components/user/dashboard/UserDashboardSubscriptions.vue'
import UserDashboardCharts from '@/components/user/dashboard/UserDashboardCharts.vue'
import UserDashboardDatePresets from '@/components/user/dashboard/core/UserDashboardDatePresets.vue'
import UserDashboardRefreshControl from '@/components/user/dashboard/core/UserDashboardRefreshControl.vue'
import UserDashboardKeyRanking from '@/components/user/dashboard/insights/UserDashboardKeyRanking.vue'
import UserDashboardSpendExplorer from '@/components/user/dashboard/insights/UserDashboardSpendExplorer.vue'
import UserDashboardKeyDrilldown from '@/components/user/dashboard/insights/UserDashboardKeyDrilldown.vue'
import UserDashboardActiveNow from '@/components/user/dashboard/insights/UserDashboardActiveNow.vue'
import UserDashboardConsistency from '@/components/user/dashboard/insights/UserDashboardConsistency.vue'
import UserDashboardErrors from '@/components/user/dashboard/insights/UserDashboardErrors.vue'
import { sortDashboardKeys, type KeySort } from '@/components/user/dashboard/insights/keyRanking'
import { aggregateRollingAndConsistency, deriveDashboardHealth } from '@/components/user/dashboard/insights/aggregate'
import { isDashboardRangeValid } from '@/components/user/dashboard/insights/dateRange'
import { exportDashboardCsv } from '@/components/user/dashboard/insights/exportCsv'
import type { DashboardRange, DashboardHealth, DashboardKeyUsageRow, DashboardRolling30d, ActiveNowWindow, DashboardConsistency, DashboardErrorRow, DashboardKeyDrilldownState, DashboardKeyInfo } from '@/components/user/dashboard/insights/types'
import type { GroupStat, ModelStat, PlatformQuotaItem, TrendDataPoint, UsageStatsResponse, User } from '@/types'

const { t } = useI18n()
const authStore = useAuthStore()
const subscriptionStore = useSubscriptionStore()
const appStore = useAppStore()
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const loading = ref(false)
/** How fast the account is spending now, for the subscription plans' pulse (the wallet computes its own). */
const pulseClock = ref(Date.now())
const subscriptionPulse = computed(() => {
  const hour = snapshot.value?.activeNow.find((window) => window.id === '60m')
  const rolling = snapshot.value?.rolling30
  if (!hour) return null
  return spendPulse({ now: new Date(pulseClock.value), lastCallAt: hour.lastCallAt, requests60m: hour.requests, requests30d: rolling?.requests ?? null, activeDays30d: rolling?.activeDays ?? null })
})
/** Loading as the sections see it: only while there is no snapshot to show. */
const sectionLoading = computed(() => loading.value && !snapshot.value)
const keyLoading = ref(false)
const activeNowLoading = ref(false)
const rollingLoading = ref(false)
const errorsLoading = ref(false)
const errorsUnavailable = ref(false)
const errorDetail = ref<import('@/types').UserErrorRequestDetail | null>(null)
const errorDetailLoading = ref(false)
const errorDetailError = ref(false)
const errorDetailBodyVisible = ref(false)
let errorDetailRequestVersion = 0
let drilldownVersion = 0
let refreshQueued = false
const error = ref(false)
const updatedAt = ref('')
const lastGoodAt = ref('')
const selectedKeyId = ref<number | null>(null)
const activeWindow = ref<'60m' | '12h' | '24h'>('60m')
const keySort = ref<KeySort>('cost')
const keyOrder = ref<'asc' | 'desc'>('desc')
const range = ref<DashboardRange>(makePreset('7d'))
const requestSequence = ref(0)
const documentHidden = ref(typeof document !== 'undefined' ? document.hidden : false)
const refreshSeconds = ref(30)
const countdown = ref(30)
let timer: ReturnType<typeof setInterval> | null = null
let abortController: AbortController | null = null
let pulseTimer: ReturnType<typeof setInterval> | null = null

interface DashboardSnapshot {
  profile: User
  dashboardStats: DashboardStats
  range: DashboardRange
  rangeStats: UsageStatsResponse | null
  rolling30: DashboardRolling30d | null
  /** The runway's habits: top-ups in the history and daily spend over 30 days (ledger USD). */
  wallet: { topUps: TopUp[]; daily: DaySpend[] }
  quotas: PlatformQuotaItem[]
  trend: TrendDataPoint[]
  models: ModelStat[]
  groups: GroupStat[]
  keyRows: DashboardKeyUsageRow[]
  keyActivityUnavailable: boolean
  activeNow: ActiveNowWindow[]
  consistency: DashboardConsistency | null
  errors: DashboardErrorRow[]
  health: DashboardHealth
  lowBalance: { visible: boolean; thresholdCny: number; dismissed: boolean }
  keys: DashboardKeyInfo[]
}
const snapshot = ref<DashboardSnapshot | null>(null)
const selectedKeyInfo = computed<DashboardKeyInfo | null>(() => snapshot.value?.keys.find((key) => key.id === selectedKeyId.value) ?? null)
const keyDrilldown = ref<DashboardKeyDrilldownState>({ keyInfo: null, daily: null, models: [], loading: false, dailyLoading: false, modelsLoading: false, dailyError: false, modelsError: false })
const refreshControlSeconds = computed(() => refreshSeconds.value)

function pad(value: number): string { return String(value).padStart(2, '0') }
function localDate(date: Date): string { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` }
function shiftDate(date: Date, amount: number): Date { const next = new Date(date); next.setDate(next.getDate() + amount); return next }
function monday(date: Date): Date { const day = date.getDay(); return shiftDate(date, day === 0 ? -6 : 1 - day) }
function makePreset(preset: DashboardRange['preset'], now = new Date()): DashboardRange {
  const today = localDate(now)
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let end = new Date(start)
  if (preset === '7d') start = shiftDate(start, -6)
  else if (preset === '30d') start = shiftDate(start, -29)
  else if (preset === 'thisWeek') start = monday(start)
  else if (preset === 'lastWeek') { end = shiftDate(monday(start), -1); start = shiftDate(end, -6) }
  else if (preset === 'thisMonth') start = new Date(start.getFullYear(), start.getMonth(), 1)
  return { startDate: localDate(start), endDate: preset === 'lastWeek' ? localDate(end) : today, timezone, preset }
}
function setRange(value: DashboardRange) {
  const next = { ...value, timezone }
  if (next.preset !== 'custom') Object.assign(next, makePreset(next.preset))
  range.value = next
  if (isDashboardRangeValid(next)) void refreshAll()
}
function last30Range(): DashboardRange { return makePreset('30d') }
function userStorage(name: string, id = authStore.user?.id): string { return `account-insights:${name}:${id ?? 'anonymous'}` }
function loadRefreshPreference() {
  const stored = localStorage.getItem(userStorage('refresh-interval'))
  if (stored !== null) {
    const saved = Number(stored)
    if ([0, 30, 60, 300, 900].includes(saved)) refreshSeconds.value = saved
  } else {
    const legacy = localStorage.getItem(`account-usage-auto-refresh:${authStore.user?.id ?? 'anonymous'}`)
    refreshSeconds.value = legacy === 'false' ? 0 : 30
  }
  countdown.value = refreshSeconds.value
}
function saveRefreshPreference() { localStorage.setItem(userStorage('refresh-interval'), String(refreshSeconds.value)) }
function setRefreshInterval(seconds: number) {
  refreshSeconds.value = [0, 30, 60, 300, 900].includes(seconds) ? seconds : 0
  saveRefreshPreference()
  countdown.value = refreshSeconds.value
  syncTimers()
}
function stopTimers() {
  if (timer !== null) clearInterval(timer)
  if (pulseTimer !== null) clearInterval(pulseTimer)
  timer = pulseTimer = null
}
function syncTimers() {
  stopTimers()
  if (documentHidden.value || authStore.user?.id == null) return
  if (refreshSeconds.value > 0) timer = setInterval(onTimerTick, 1000)
  // Expire the activity pulse even when automatic refresh is off.
  pulseClock.value = Date.now()
  pulseTimer = setInterval(() => { pulseClock.value = Date.now() }, 30_000)
}
function onTimerTick() { if (documentHidden.value || loading.value || refreshSeconds.value <= 0) return; countdown.value -= 1; if (countdown.value <= 0) { countdown.value = refreshSeconds.value; void refreshAll() } }
function isCurrent(sequence: number, accountId: number): boolean { return sequence === requestSequence.value && authStore.user?.id === accountId }
function numeric(value: unknown): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0 }
function sortRows(rows: DashboardKeyUsageRow[]): DashboardKeyUsageRow[] {
  return sortDashboardKeys(rows, keySort.value, keyOrder.value)
}
function setKeySort(value: KeySort) {
  keyOrder.value = keySort.value === value
    ? (keyOrder.value === 'asc' ? 'desc' : 'asc')
    : (value === 'favouriteModel' ? 'asc' : 'desc')
  keySort.value = value
  if (snapshot.value) snapshot.value.keyRows = sortRows(snapshot.value.keyRows)
}
function exportCsv() { if (!snapshot.value) return; exportDashboardCsv({ range: snapshot.value.range, rangeStats: snapshot.value.rangeStats, models: snapshot.value.models, keys: snapshot.value.keyRows }) }
function profileLowBalance(profile: User) {
  const thresholdCny = balanceWarningThreshold(profile, appStore.cachedPublicSettings, localStorage.getItem(userStorage('warning-threshold')))
  const dismissed = localStorage.getItem(userStorage('warning-dismissed')) === '1'
  const state = accountBalanceNotice(profile, thresholdCny)
  return { visible: Boolean(state), thresholdCny: thresholdCny ?? 210, dismissed: state === 'empty' ? false : dismissed }
}
function clearRefreshState() {
  loading.value = false
  keyLoading.value = false
  activeNowLoading.value = false
  rollingLoading.value = false
  errorsLoading.value = false
}
function finishRefresh() {
  clearRefreshState()
  if (refreshQueued) {
    refreshQueued = false
    void refreshAll()
  }
}
async function refreshAll(forceSubscription = false) {
  if (loading.value) {
    refreshQueued = true
    return
  }
  const accountId = authStore.user?.id
  // A tab can stay open past local midnight. Keep explicit dates fixed.
  if (range.value.preset !== 'custom') {
    const current = makePreset(range.value.preset)
    if (current.startDate !== range.value.startDate || current.endDate !== range.value.endDate) {
      range.value = current
    }
  }
  const requestedRange = range.value
  if (accountId == null || !isDashboardRangeValid(requestedRange)) return
  if (resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription)) {
    void subscriptionStore.fetchActiveSubscriptions(forceSubscription).catch(() => { /* Subscription state reports its own partial failure. */ })
  }
  abortController?.abort(); abortController = new AbortController()
  const signal = abortController.signal
  const sequence = ++requestSequence.value
  // Sections show a loading state only before their first data (or for another account); a refresh keeps them on screen
  // and replaces their figures in place (owner, 6 December: no whole-page refresh snapshot).
  const firstLoad = !snapshot.value || snapshot.value.profile.id !== accountId
  loading.value = true; keyLoading.value = firstLoad; activeNowLoading.value = firstLoad; rollingLoading.value = firstLoad; errorsLoading.value = firstLoad
  const selected = { start_date: requestedRange.startDate, end_date: requestedRange.endDate, timezone: requestedRange.timezone }
  const rolling = last30Range()
  const results = await Promise.allSettled([
    getProfile({ signal }),
    usageAPI.getDashboardStats({ signal }),
    usageAPI.getStatsByRange(selected, { signal }),
    usageAPI.getDashboardSnapshotV2({ ...selected, granularity: requestedRange.preset === 'today' ? 'hour' : 'day', include_trend: true, include_model_stats: true, include_group_stats: true, include_key_activity: true }, { signal }),
    getMyPlatformQuotas({ signal }),
    usageAPI.getStatsByRange({ start_date: rolling.startDate, end_date: rolling.endDate, timezone: rolling.timezone }, { signal }),
    usageAPI.getDashboardTrend({ start_date: rolling.startDate, end_date: rolling.endDate, timezone: rolling.timezone, granularity: 'day' }, { signal }),
    usageAPI.listMyErrorRequests({ ...selected, page: 1, page_size: 10, sort_by: 'created_at', sort_order: 'desc' }, { signal }),
    // The user's own top-ups (payments and codes are both redeem records): the runway learns their usual wallet from them.
    redeemAPI.getHistory(1, 50),
  ])
  if (!isCurrent(sequence, accountId) || signal.aborted) return
  // Keep the last good chart while the queued request loads a newer selection.
  if (range.value !== requestedRange && isDashboardRangeValid(range.value)) {
    finishRefresh()
    return
  }
  const profileResult = results[0]; const statsResult = results[1]; const rangeResult = results[2]
  if (profileResult.status !== 'fulfilled' || statsResult.status !== 'fulfilled' || rangeResult.status !== 'fulfilled' || profileResult.value.id !== accountId) {
    error.value = true
    finishRefresh()
    return
  }
  const profile = profileResult.value; const dashboardStats = statsResult.value; const rangeStats = rangeResult.value
  const snapshotResult = results[3].status === 'fulfilled' ? results[3].value : null
  const quotas = results[4].status === 'fulfilled' ? results[4].value.platform_quotas ?? [] : []
  const rollingStats = results[5].status === 'fulfilled' ? results[5].value : null
  const rollingTrend = results[6].status === 'fulfilled' ? results[6].value.trend ?? [] : []
  const activity = snapshotResult?.key_activity_status === 'available' ? snapshotResult.key_activity : null
  const keyActivityUnavailable = !activity || activity.coverage !== 'retained_logs'
  const previous = snapshot.value?.range.startDate === requestedRange.startDate && snapshot.value?.range.endDate === requestedRange.endDate ? snapshot.value : null
  const keyRows = activity && !keyActivityUnavailable ? sortRows(activity.keys.map(key => ({
    apiKeyId: key.api_key_id, keyName: key.key_name, status: key.status, deleted: key.deleted,
    selectedRangeCostUsd: key.range_actual_cost, lifetimeCostUsd: key.lifetime_actual_cost, todayCostUsd: key.today_actual_cost,
    requests: key.requests, inputTokens: key.input_tokens, cacheCreationTokens: key.cache_creation_tokens,
    cacheReadTokens: key.cache_read_tokens, outputTokens: key.output_tokens, totalTokens: key.total_tokens,
    favouriteModel: key.favourite_model, lastUsedAt: key.last_used_at,
  }))) : previous?.keyRows ?? []
  const activeNow: ActiveNowWindow[] = activity && !keyActivityUnavailable ? activity.active_windows.map(window => ({
    id: window.id, requests: window.requests, tokens: window.tokens, rpm: window.rpm, tpm: window.tpm,
    lastCallAt: window.last_call_at, modelShares: window.model_shares,
  })) : previous?.activeNow ?? []
  const keysResult: DashboardKeyInfo[] = keyRows.map(key => ({ id: key.apiKeyId, name: key.keyName, deleted: key.deleted }))
  const { rolling30, consistency } = aggregateRollingAndConsistency(rolling.startDate, rolling.endDate, rollingStats, rollingTrend)
  const failedOptional = results.some((result, index) => result.status === 'rejected' && index !== 4 && index !== 7 && index !== 8)
  const historyResult = results[8]
  const topUps = historyResult.status === 'fulfilled'
    ? (historyResult.value.items ?? []).filter((item) => (item.type === 'balance' || item.type === 'admin_balance') && Number(item.value) > 0).map((item) => ({ amountUsd: Number(item.value), at: item.used_at || item.created_at }))
    : previous?.wallet.topUps ?? []
  const wallet = { topUps, daily: rollingTrend.map((point) => ({ date: point.date, usd: Number(point.actual_cost) || 0 })) }
  const quotaAttention = quotas.some((quota) => (['daily', 'weekly', 'monthly'] as const).some((window) => { const limit = quota[`${window}_limit_usd`]; return limit != null && limit > 0 && numeric(quota[`${window}_usage_usd`]) / limit >= 0.8 }))
  const lowBalance = profileLowBalance(profile)
  const requiredFields = [
    dashboardStats.total_requests,
    dashboardStats.total_tokens,
    dashboardStats.today_actual_cost,
    dashboardStats.rpm,
    dashboardStats.tpm,
    rangeStats.total_requests,
    rangeStats.total_tokens,
    rangeStats.total_actual_cost,
    rangeStats.average_duration_ms,
  ]
  const requiredFailed = requiredFields.some((value) => !Number.isFinite(Number(value)))
  const health = deriveDashboardHealth({ loaded: true, stale: failedOptional || keyActivityUnavailable, lowBalance: lowBalance.visible && !lowBalance.dismissed, quotaAttention, requiredFailed })
  const errorResult = results[7]
  errorsUnavailable.value = errorResult.status === 'rejected'
  const errors = errorResult.status === 'fulfilled' ? errorResult.value.items.map((item) => ({ id: item.id, created_at: item.created_at, model: item.model, inbound_endpoint: item.inbound_endpoint, status_code: item.status_code, category: item.category, platform: item.platform, message: item.message, key_name: item.key_name })) : []
  if (!previous && snapshot.value) {
    closeKeyDrilldown()
    closeErrorDetail()
  }
  snapshot.value = { profile, dashboardStats, range: { ...requestedRange }, rangeStats, rolling30, wallet, quotas, trend: snapshotResult?.trend ?? [], models: snapshotResult?.models ?? [], groups: snapshotResult?.groups ?? [], keyRows, keyActivityUnavailable, activeNow, consistency, errors, health, lowBalance, keys: keysResult }
  authStore.user = profile; updatedAt.value = new Date().toISOString(); lastGoodAt.value = updatedAt.value; error.value = failedOptional
  countdown.value = refreshSeconds.value
  finishRefresh()
}
// A key picked in the spend explorer opens the same details as the key list, which sit further down the page,
// so the details are brought into view.
function openKeyFromExplorer(apiKeyId: number) {
  void openKeyDrilldown(apiKeyId)
  void nextTick(() => document.querySelector('[data-testid="account-key-drilldown"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
}
async function openKeyDrilldown(apiKeyId: number) {
  if (snapshot.value?.keyRows.find(key => key.apiKeyId === apiKeyId)?.deleted) return
  const version = ++drilldownVersion
  const displayedRange = snapshot.value?.range ?? range.value
  selectedKeyId.value = apiKeyId
  keyDrilldown.value = {
    keyInfo: selectedKeyInfo.value,
    daily: null,
    models: [],
    loading: true,
    dailyLoading: true,
    modelsLoading: true,
    dailyError: false,
    modelsError: false,
  }

  const dailyRequest = usageAPI.getMyApiKeyDailyUsage(apiKeyId, 30, timezone)
  const modelsRequest = usageAPI.getDashboardModels({
    api_key_id: apiKeyId,
    start_date: displayedRange.startDate,
    end_date: displayedRange.endDate,
    timezone: displayedRange.timezone,
    model_source: 'requested',
  })
  const [dailyResult, modelsResult] = await Promise.allSettled([dailyRequest, modelsRequest])
  if (version !== drilldownVersion || selectedKeyId.value !== apiKeyId) return

  keyDrilldown.value = {
    keyInfo: selectedKeyInfo.value,
    daily: dailyResult.status === 'fulfilled' ? dailyResult.value : null,
    models: modelsResult.status === 'fulfilled' ? modelsResult.value.models ?? [] : [],
    loading: false,
    dailyLoading: false,
    modelsLoading: false,
    dailyError: dailyResult.status === 'rejected',
    modelsError: modelsResult.status === 'rejected',
  }
}
function closeKeyDrilldown() {
  ++drilldownVersion
  selectedKeyId.value = null
  keyDrilldown.value = { keyInfo: null, daily: null, models: [], loading: false, dailyLoading: false, modelsLoading: false, dailyError: false, modelsError: false }
}
async function openErrorDetail(id: number) {
  const version = ++errorDetailRequestVersion
  errorDetailBodyVisible.value = false
  errorDetail.value = null
  errorDetailError.value = false
  errorDetailLoading.value = true
  try {
    const detail = await usageAPI.getMyErrorDetail(id)
    if (version === errorDetailRequestVersion) errorDetail.value = detail
  } catch {
    if (version === errorDetailRequestVersion) errorDetailError.value = true
  } finally {
    if (version === errorDetailRequestVersion) errorDetailLoading.value = false
  }
}
function closeErrorDetail() {
  errorDetailRequestVersion += 1
  errorDetail.value = null
  errorDetailLoading.value = false
  errorDetailError.value = false
  errorDetailBodyVisible.value = false
}
function onVisibilityChange() {
  documentHidden.value = document.hidden
  syncTimers()
  if (!documentHidden.value && refreshSeconds.value > 0 && !loading.value) {
    countdown.value = refreshSeconds.value
    void refreshAll()
  }
}
function onDismissed() { if (snapshot.value) snapshot.value.lowBalance = profileLowBalance(snapshot.value.profile) }
watch(() => authStore.user?.id, (id, previous) => {
  if (id === previous) return
  ++requestSequence.value
  abortController?.abort()
  refreshQueued = false
  clearRefreshState()
  closeKeyDrilldown()
  closeErrorDetail()
  snapshot.value = null
  error.value = false
  lastGoodAt.value = ''
  updatedAt.value = ''
  if (id != null) {
    if (!isDashboardRangeValid(range.value)) range.value = makePreset('7d')
    loadRefreshPreference()
    void refreshAll()
  }
  syncTimers()
})
onMounted(() => {
  loadRefreshPreference()
  window.addEventListener('account-insights-warning-dismissed', onDismissed)
  window.addEventListener('account-insights-warning-changed', onDismissed)
  document.addEventListener('visibilitychange', onVisibilityChange)
  syncTimers()
  void refreshAll()
})
onBeforeUnmount(() => {
  ++drilldownVersion
  ++requestSequence.value
  ++errorDetailRequestVersion
  abortController?.abort()
  stopTimers()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('account-insights-warning-dismissed', onDismissed)
  window.removeEventListener('account-insights-warning-changed', onDismissed)
})
</script>

<style scoped>
:deep(.account-overview-control .account-date-control), :deep(.account-overview-control .account-refresh-control) { width: 100%; }
:deep(.account-overview-control select) { min-height: 42px; width: 100%; }
</style>
