<template>
  <div class="lookup relative flex min-h-screen flex-col">
    <!-- Header (same pattern as HomeView) -->
    <header class="ag-public-header sticky top-0 z-30 border-y border-gray-200 px-6 py-4 dark:border-dark-800">
      <nav class="mx-auto flex max-w-6xl items-center justify-between">
        <router-link to="/home" class="flex items-center gap-3">
          <!-- The mark is the letters AG: no wordmark beside it (owner, 6 December 2026); the name stays for screen readers. -->
          <AgGlitchMark class="shrink-0" :size="52" :label="siteName" />
          <span class="sr-only">{{ siteName }}</span>
        </router-link>
        <div class="flex items-center gap-3">
          <LocaleSwitcher />
          <a
            v-if="docUrl"
            :href="docUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-dark-400 dark:hover:bg-dark-800 dark:hover:text-white"
            :title="t('home.viewDocs')"
          >
            <Icon name="book" size="md" />
          </a>
          <button
            @click="toggleTheme"
            class="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-dark-400 dark:hover:bg-dark-800 dark:hover:text-white"
            :title="isDark ? t('home.switchToLight') : t('home.switchToDark')"
          >
            <Icon v-if="isDark" name="sun" size="md" />
            <Icon v-else name="moon" size="md" />
          </button>
        </div>
      </nav>
    </header>

    <!-- Main Content -->
    <main class="lookup-main flex-1 w-full max-w-6xl mx-auto">
      <!-- Hero -->
      <div class="lookup-intro text-center">
        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight mb-3 text-gray-900 dark:text-white">
          {{ t('keyUsage.title') }}
        </h1>
        <p class="text-gray-500 dark:text-dark-400 text-base max-w-md mx-auto">
          {{ t('keyUsage.subtitle') }}
        </p>
      </div>

      <!-- Input Section -->
      <div class="max-w-xl mx-auto">
        <div class="lookup-query">
          <div class="min-w-0 relative">
            <div class="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-dark-500">
              <Icon name="lock" size="md" />
            </div>
            <input
              id="lookup-key"
              v-model="apiKey"
              :aria-label="t('common.apiKeyField')"
              aria-describedby="lookup-note"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              @input="clearResults"
              :type="keyVisible ? 'text' : 'password'"
              :placeholder="t('keyUsage.placeholder')"
              class="input-ring w-full h-12 pl-12 pr-12 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 transition-all dark:border-dark-700 dark:bg-dark-900 dark:text-white dark:placeholder:text-dark-500"
              @keydown.enter="!$event.isComposing && queryKey()"
            />
            <RevealButton v-model="keyVisible" aria-controls="lookup-key" :field="t('common.apiKeyField')" />
          </div>
          <button
            @click="queryKey()"
            :disabled="isQuerying || invalidDates"
            class="btn btn-primary lookup-submit"
          >
            <Icon v-if="isQuerying" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            <Icon v-else name="search" size="sm" />
            {{ isQuerying ? t('keyUsage.querying') : t('keyUsage.query') }}
          </button>
        </div>
        <p id="lookup-note" class="lookup-note mt-3 text-center">
          {{ t('keyUsage.privacyNote') }}
        </p>

        <div v-if="showDatePicker" class="lookup-dates">
          <p id="lookup-period">{{ t('keyUsage.dateRange') }}</p>
          <div class="ag-segmented" role="group" aria-labelledby="lookup-period">
            <button
              v-for="range in dateRanges"
              :key="range.key"
              type="button"
              :aria-pressed="currentRange === range.key"
              :disabled="isQuerying"
              @click="setDateRange(range.key)"
            >{{ range.label }}</button>
          </div>
          <div v-if="currentRange === 'custom'" class="lookup-custom">
            <label>
              {{ t('dates.startDate') }}
              <input v-model="customStartDate" type="date" class="input" :disabled="isQuerying"
                     :aria-invalid="invalidDates || undefined" :aria-describedby="invalidDates ? 'lookup-invalid' : undefined" />
            </label>
            <label>
              {{ t('dates.endDate') }}
              <input v-model="customEndDate" type="date" class="input" :disabled="isQuerying"
                     :aria-invalid="invalidDates || undefined" :aria-describedby="invalidDates ? 'lookup-invalid' : undefined" />
            </label>
            <button type="button" class="btn btn-primary" :disabled="isQuerying || invalidDates" @click="queryKey()">
              {{ t('keyUsage.apply') }}
            </button>
          </div>
          <p v-if="invalidDates" id="lookup-invalid" role="alert">{{ t('keyUsage.invalidRange') }}</p>
        </div>
      </div>

      <!-- Results Container -->
      <div v-if="showResults" class="lookup-results" :aria-busy="isQuerying">
        <div v-if="showLoading" class="lookup-loading" role="status">{{ t('keyUsage.querying') }}</div>
        <div v-else-if="resultData" class="lookup-content">
          <div v-if="statusInfo" class="lookup-status" role="status">
            <strong>{{ statusInfo.label }}</strong>
            <span :class="statusInfo.isActive ? 'text-emerald-600' : 'text-rose-600'">
              {{ statusInfo.statusText }}
            </span>
          </div>

          <div v-if="ringItems.length" class="lookup-meters">
            <div v-for="(ring, i) in ringItems" :key="i" class="lookup-meter">
              <h2><Icon :name="ring.iconType" size="sm" />{{ ring.title }}</h2>
              <div
                v-if="!ring.isBalance"
                class="lookup-gauge"
                role="meter"
                :aria-label="ring.title"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="ring.pct"
              >
                <svg viewBox="0 0 160 160" aria-hidden="true">
                  <path :d="RING_PATH" fill="none" stroke="currentColor" stroke-width="10" opacity="0.15" />
                  <path
                    :d="RING_PATH"
                    class="progress-ring"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="10" stroke-linecap="butt" stroke-linejoin="miter"
                    :stroke-dasharray="RING_PERIMETER"
                    :stroke-dashoffset="getRingOffset(ring)"
                  />
                </svg>
                <div aria-hidden="true">
                  <strong>{{ displayPcts[i] ?? 0 }}%</strong>
                  <span>{{ t('keyUsage.used') }}</span>
                </div>
              </div>
              <strong class="lookup-amount" :class="ring.isBalance ? 'lookup-balance' : getUsageColor(ring.pct)">
                <span>{{ ring.amount }}</span>
                <span v-if="ring.limit">/ {{ ring.limit }}</span>
              </strong>
              <span v-if="ring.resetAt" class="lookup-reset">{{ formatResetTime(ring.resetAt) }}</span>
            </div>
          </div>

          <section v-if="detailRows.length" class="lookup-section">
            <h2>{{ t('keyUsage.detailInfo') }}</h2>
            <dl>
              <div v-for="(row, i) in detailRows" :key="i" class="lookup-detail">
                <dt><Icon :name="row.icon" size="sm" :class="row.iconColor" />{{ row.label }}</dt>
                <dd :class="row.valueClass">{{ row.value }}</dd>
              </div>
            </dl>
          </section>

          <section v-if="usageStatCells.length" class="lookup-section">
            <h2>{{ t('keyUsage.tokenStats') }}</h2>
            <ReadingGrid class="lookup-stats" :items="usageStatCells" />
          </section>

          <section v-if="showDailyUsage" class="lookup-section">
            <div class="lookup-heading">
              <h2 id="lookup-daily">{{ t('keyUsage.dailyDetail') }}</h2>
              <div class="ag-segmented ag-segmented-sm" role="group" aria-labelledby="lookup-daily">
                <button v-for="option in dailyUsageOptions" :key="option.value" type="button"
                        :aria-pressed="dailyUsageDays === option.value"
                        :disabled="isQuerying || invalidDates" @click="setDailyUsageDays(option.value)">
                  {{ option.label }}
                </button>
              </div>
            </div>
            <KeyUsageBreakdown v-if="dailyUsageRows.length" :rows="dailyUsageRows" by="date" />
            <p v-else>{{ t('keyUsage.noDailyUsage') }}</p>
          </section>

          <section v-if="modelStats.length" class="lookup-section">
            <div class="lookup-heading">
              <h2 id="lookup-models">{{ t('keyUsage.modelStats') }}</h2>
              <span>{{ appliedPeriod }}</span>
            </div>
            <KeyUsageBreakdown :rows="modelStats" by="model" />
          </section>
        </div>
      </div>
    </main>

    <!-- Footer (same pattern as HomeView) -->
    <footer class="relative z-10 border-t border-gray-200/50 px-6 py-8 dark:border-dark-800/50">
      <div class="mx-auto flex max-w-6xl flex-col items-center justify-center gap-4 text-center sm:flex-row sm:text-left">
        <p class="text-sm text-gray-500 dark:text-dark-400">
          &copy; {{ currentYear }} {{ siteName }}. {{ t('home.footer.allRightsReserved') }}
        </p>
        <div class="flex items-center gap-4">
          <a
            v-if="docUrl"
            :href="docUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="text-sm text-gray-500 transition-colors hover:text-gray-700 dark:text-dark-400 dark:hover:text-white"
          >{{ t('home.docs') }}</a>
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import ReadingGrid from '@/components/common/ReadingGrid.vue'
import KeyUsageBreakdown from '@/components/keys/KeyUsageBreakdown.vue'
import RevealButton from '@/components/common/RevealButton.vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { formatCny } from '@/utils/currency'
import { ref, shallowRef, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import { buildGatewayUrl } from '@/api/client'
import { formatDateLocalInput } from '@/utils/format'
import { sanitizeUrl } from '@/utils/url'
import { DEFAULT_SITE_NAME } from '@/utils/branding'

const { t, locale } = useI18n()
const appStore = useAppStore()
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))

// ==================== Site Settings (same as HomeView) ====================

const siteName = computed(() => appStore.cachedPublicSettings?.site_name || appStore.siteName || DEFAULT_SITE_NAME)
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))

// ==================== Theme (same as HomeView) ====================

const isDark = ref(document.documentElement.classList.contains('dark'))

function toggleTheme() {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
  localStorage.setItem('theme', isDark.value ? 'dark' : 'light')
}

const currentYear = computed(() => new Date().getFullYear())

// ==================== Key Query State ====================

const apiKey = ref('')
const keyVisible = ref(false)
const isQuerying = ref(false)
const showResults = computed(() => isQuerying.value || !!resultData.value)
const showLoading = computed(() => isQuerying.value && !resultData.value)
const showDatePicker = ref(false)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const resultData = shallowRef<any>(null)
const now = ref(new Date())
let resetTimer: ReturnType<typeof setInterval> | null = null

// ==================== Date Range State ====================

type DateRangeKey = 'today' | '7d' | '30d' | 'custom'
const currentRange = ref<DateRangeKey>('today')
const customStartDate = ref('')
const customEndDate = ref('')
const invalidDates = computed(() => currentRange.value === 'custom' && (
  !customStartDate.value || !customEndDate.value || customStartDate.value > customEndDate.value
))
const appliedPeriod = ref('')
const dailyUsageDays = ref<7 | 30 | 90>(30)

const dateRanges = computed(() => [
  { key: 'today' as const, label: t('keyUsage.dateRangeToday') },
  { key: '7d' as const, label: t('keyUsage.dateRange7d') },
  { key: '30d' as const, label: t('keyUsage.dateRange30d') },
  { key: 'custom' as const, label: t('keyUsage.dateRangeCustom') },
])

const dailyUsageOptions = computed(() => [
  { value: 7 as const, label: t('keyUsage.dateRange7d') },
  { value: 30 as const, label: t('keyUsage.dateRange30d') },
  { value: 90 as const, label: t('keyUsage.dateRange90d') },
])

function setDateRange(key: DateRangeKey) {
  if (isQuerying.value) return
  if (key === 'custom') {
    if (!customStartDate.value && !customEndDate.value) {
      const dates = getDateParams()
      customStartDate.value = dates.get('start_date') ?? ''
      customEndDate.value = dates.get('end_date') ?? ''
    }
    currentRange.value = key
    return
  }
  currentRange.value = key
  void queryKey()
}

function getDateParams(): URLSearchParams {
  const today = new Date()
  const start = new Date(today)
  // The service includes both dates. Count calendar days across clock changes.
  const days = currentRange.value === '7d' ? 7 : currentRange.value === '30d' ? 30 : 1
  start.setDate(start.getDate() - days + 1)
  const custom = currentRange.value === 'custom'
  return new URLSearchParams({
    start_date: custom ? customStartDate.value : formatDateLocalInput(start),
    end_date: custom ? customEndDate.value : formatDateLocalInput(today),
    days: String(dailyUsageDays.value),
    timezone: getBrowserTimezone(),
  })
}

function setDailyUsageDays(days: 7 | 30 | 90) {
  if (dailyUsageDays.value === days) return
  dailyUsageDays.value = days
  if (resultData.value && apiKey.value.trim()) {
    queryKey()
  }
}

// ==================== Ring Animation ====================

// Right-angle A.G. frame: starts at 12 o'clock and fills clockwise.
const RING_INSET = 12
const RING_PATH = `M80 ${RING_INSET}H${160 - RING_INSET}V${160 - RING_INSET}H${RING_INSET}V${RING_INSET}Z`
const RING_PERIMETER = 4 * (160 - 2 * RING_INSET)

let unmounted = false
const ringAnimated = ref(false)
const displayPcts = ref<number[]>([])

let frame: number | null = null
let delay: ReturnType<typeof setTimeout> | null = null
let request: AbortController | null = null
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

interface RingItem {
  title: string
  pct: number
  amount: string
  limit?: string
  isBalance?: boolean
  iconType: 'clock' | 'calendar' | 'banknote'
  resetAt?: string | null
}

function getRingOffset(ring: RingItem): number {
  if (!ringAnimated.value) return RING_PERIMETER
  if (ring.isBalance) return 0
  return RING_PERIMETER - (Math.min(ring.pct, 100) / 100) * RING_PERIMETER
}

function stopAnimation() {
  if (frame !== null) cancelAnimationFrame(frame)
  if (delay !== null) clearTimeout(delay)
  frame = delay = null
}

function showFinalMeters() {
  stopAnimation()
  ringAnimated.value = true
  displayPcts.value = ringItems.value.map(item => item.pct)
}

function triggerRingAnimation(items: RingItem[]) {
  stopAnimation()
  if (motion.matches || document.hidden || items.every(item => item.isBalance)) {
    showFinalMeters()
    return
  }
  ringAnimated.value = false
  displayPcts.value = items.map(() => 0)
  const targets = items.map(item => item.pct)
  frame = requestAnimationFrame(() => {
    frame = null
    if (unmounted) return
    delay = setTimeout(() => {
      delay = null
      if (unmounted) return
      ringAnimated.value = true
      const start = performance.now()
      function tick() {
        if (unmounted) return
        const progress = Math.min((performance.now() - start) / 1000, 1)
        const ease = 1 - (1 - progress) ** 3
        displayPcts.value = targets.map(target => Math.round(ease * target))
        frame = progress < 1 ? requestAnimationFrame(tick) : null
      }
      frame = requestAnimationFrame(tick)
    }, 50)
  })
}

// ==================== Computed Data ====================

const statusInfo = computed(() => {
  const data = resultData.value
  if (!data) return null

  if (data.mode === 'quota_limited') {
    const isValid = data.isValid !== false
    const statusMap: Record<string, string> = {
      active: t('keyUsage.active'),
      quota_exhausted: t('keyUsage.exhausted'),
      expired: t('keyUsage.expired'),
    }
    return {
      label: t('keyUsage.quotaMode'),
      statusText: statusMap[data.status] || data.status || t('keyUsage.unknown'),
      isActive: isValid && data.status === 'active',
    }
  }

  return {
    label: data.planName || t('keyUsage.walletBalance'),
    statusText: t('keyUsage.active'),
    isActive: true,
  }
})

const ringItems = computed<RingItem[]>(() => {
  const data = resultData.value
  if (!data) return []

  const items: RingItem[] = []

  if (data.mode === 'quota_limited') {
    if (data.quota) {
      const pct = data.quota.limit > 0 ? Math.min(Math.round((data.quota.used / data.quota.limit) * 100), 100) : 0
      items.push({ title: t('keyUsage.totalQuota'), pct, amount: money(data.quota.used), limit: money(data.quota.limit), iconType: 'banknote' })
    }
    if (data.rate_limits) {
      const windowLabels: Record<string, string> = { '5h': t('keyUsage.limit5h'), '1d': t('keyUsage.limitDaily'), '7d': t('keyUsage.limit7d') }
      const windowIcons: Record<string, 'clock' | 'calendar'> = { '5h': 'clock', '1d': 'calendar', '7d': 'calendar' }
      for (const rl of data.rate_limits) {
        const pct = rl.limit > 0 ? Math.min(Math.round((rl.used / rl.limit) * 100), 100) : 0
        items.push({
          title: windowLabels[rl.window] || rl.window,
          pct,
          amount: money(rl.used), limit: money(rl.limit),
          iconType: windowIcons[rl.window] || 'clock',
          resetAt: rl.reset_at,
        })
      }
    }
  } else {
    if (data.subscription) {
      const sub = data.subscription
      const limits = [
        { label: t('keyUsage.limitWeekly'), usage: sub.weekly_usage_usd, limit: sub.weekly_limit_usd },
      ]
      for (const l of limits) {
        if (l.limit != null && l.limit > 0) {
          const pct = Math.min(Math.round((l.usage / l.limit) * 100), 100)
          items.push({ title: l.label, pct, amount: money(l.usage), limit: money(l.limit), iconType: 'calendar' })
        }
      }
    }
    if (!data.subscription && data.balance != null) {
      items.push({ title: t('keyUsage.walletBalance'), pct: 0, amount: money(data.balance), isBalance: true, iconType: 'banknote' })
    }
  }

  return items
})

interface DetailRow {
  iconColor: string
  icon: IconName
  label: string
  value: string
  valueClass: string
}

function getUsageColor(pct: number): string {
  if (pct > 90) return 'text-rose-500'
  if (pct > 70) return 'text-amber-500'
  return 'text-emerald-500'
}

const detailRows = computed<DetailRow[]>(() => {
  const data = resultData.value
  if (!data) return []

  const rows: DetailRow[] = []

  if (data.mode === 'quota_limited') {
    if (data.quota) {
      const remainColor = data.quota.remaining <= 0 ? 'text-rose-500'
        : data.quota.remaining < data.quota.limit * 0.1 ? 'text-amber-500'
        : 'text-emerald-500'
      rows.push({
        iconColor: 'text-emerald-500', icon: 'shield',
        label: t('keyUsage.remainingQuota'), value: money(data.quota.remaining), valueClass: remainColor,
      })
    }
    if (data.expires_at) {
      const daysLeft = data.days_until_expiry
      let expiryStr = formatDate(data.expires_at)
      if (daysLeft != null) {
        expiryStr += daysLeft > 0 ? ` ${t('keyUsage.daysLeft', { days: daysLeft })}` : daysLeft === 0 ? ` ${t('keyUsage.todayExpires')}` : ''
      }
      rows.push({
        iconColor: 'text-amber-500', icon: 'calendar',
        label: t('keyUsage.expiresAt'), value: expiryStr, valueClass: '',
      })
    }
  } else {
    rows.push({
      iconColor: 'text-emerald-500', icon: 'check',
      // 订阅功能关闭后这一行只会是「钱包余额」，标签改用不带「订阅」字样的「计费方式」。
      label: subscriptionFeatureEnabled.value ? t('keyUsage.subscriptionType') : t('keyUsage.billingType'),
      value: data.planName || t('keyUsage.walletBalance'), valueClass: '',
    })

    if (data.subscription) {
      const sub = data.subscription
      if (sub.expires_at) {
        rows.push({
          iconColor: 'text-amber-500', icon: 'calendar',
          label: t('keyUsage.subscriptionExpires'), value: formatDate(sub.expires_at), valueClass: '',
        })
      }
    }

    const weekly = data.subscription
    const remaining = weekly
      ? (weekly.weekly_limit_usd > 0 ? Math.max(0, weekly.weekly_limit_usd - weekly.weekly_usage_usd) : null)
      : data.remaining
    const remainColor = remaining != null
      ? (remaining <= 0 ? 'text-rose-500' : remaining < 10 ? 'text-amber-500' : 'text-emerald-500')
      : ''
    rows.push({
      iconColor: 'text-emerald-500', icon: 'shield',
      label: t('keyUsage.remainingQuota'), value: remaining != null ? money(remaining) : '-', valueClass: remainColor,
    })
  }

  return rows
})

interface StatCell {
  label: string
  value: string
}

const usageStatCells = computed<StatCell[]>(() => {
  const usage = resultData.value?.usage
  if (!usage) return []

  const today = usage.today || {}
  const total = usage.total || {}

  return [
    { label: t('keyUsage.todayRequests'), value: fmtNum(today.requests) },
    { label: t('keyUsage.todayInputTokens'), value: fmtNum(today.input_tokens) },
    { label: t('keyUsage.todayOutputTokens'), value: fmtNum(today.output_tokens) },
    { label: t('keyUsage.todayTokens'), value: fmtNum(today.total_tokens) },
    { label: t('keyUsage.todayCacheCreation'), value: fmtNum(today.cache_creation_tokens) },
    { label: t('keyUsage.todayCacheRead'), value: fmtNum(today.cache_read_tokens) },
    { label: t('keyUsage.todayCost'), value: money(today.actual_cost) },
    { label: t('keyUsage.rpmTpm'), value: `${usage.rpm || 0} / ${usage.tpm || 0}` },
    { label: t('keyUsage.totalRequests'), value: fmtNum(total.requests) },
    { label: t('keyUsage.totalInputTokens'), value: fmtNum(total.input_tokens) },
    { label: t('keyUsage.totalOutputTokens'), value: fmtNum(total.output_tokens) },
    { label: t('keyUsage.totalTokensLabel'), value: fmtNum(total.total_tokens) },
    { label: t('keyUsage.totalCacheCreation'), value: fmtNum(total.cache_creation_tokens) },
    { label: t('keyUsage.totalCacheRead'), value: fmtNum(total.cache_read_tokens) },
    { label: t('keyUsage.totalCost'), value: money(total.actual_cost) },
    { label: t('keyUsage.avgDuration'), value: usage.average_duration_ms ? `${Math.round(usage.average_duration_ms)} ms` : '-' },
  ]
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const modelStats = computed<any[]>(() => resultData.value?.model_stats || [])

interface DailyUsageRow {
  date: string
  requests: number
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
  actual_cost?: number
}

const dailyUsageRows = computed<DailyUsageRow[]>(() => {
  const rows = resultData.value?.daily_usage
  return Array.isArray(rows) ? rows : []
})

const showDailyUsage = computed(() => Boolean(resultData.value && Array.isArray(resultData.value.daily_usage)))

// ==================== Utility Functions ====================

function money(value: number | null | undefined): string {
  if (value == null || value < 0) return '-'
  return formatCny(Number(value))
}

function fmtNum(val: number | null | undefined): string {
  if (val == null) return '-'
  return val.toLocaleString()
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  const loc = locale.value === 'zh' ? 'zh-CN' : 'en-US'
  return d.toLocaleDateString(loc, { year: 'numeric', month: 'long', day: 'numeric' })
}

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

// ==================== API Query ====================

async function fetchUsage(key: string, params: URLSearchParams, signal: AbortSignal) {
  const url = buildGatewayUrl('/v1/usage') + '?' + params.toString()
  const res = await fetch(url, {
    headers: { 'Authorization': 'Bearer ' + key },
    signal,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const msg = body?.error?.message || body?.message || `${t('keyUsage.queryFailed')} (${res.status})`
    throw new Error(msg)
  }
  return await res.json()
}

// A new key must never display readings from an earlier request.
function clearResults() {
  request?.abort()
  request = null
  isQuerying.value = false
  resultData.value = null
  showDatePicker.value = false
  currentRange.value = 'today'
  customStartDate.value = customEndDate.value = ''
  stopAnimation()
  syncResetTimer()
}

async function queryKey() {
  if (isQuerying.value || invalidDates.value) return
  const key = apiKey.value.trim()
  if (!key) {
    appStore.showInfo(t('keyUsage.enterApiKey'))
    return
  }

  isQuerying.value = true
  const params = getDateParams()
  request = new AbortController()
  const { signal } = request
  try {
    const data = await fetchUsage(key, params, signal)
    if (signal.aborted) return
    resultData.value = data
    const start = params.get('start_date')!
    const end = params.get('end_date')!
    appliedPeriod.value = start === end ? start : `${start} – ${end}`
    showDatePicker.value = true
    syncResetTimer()
    nextTick(() => {
      if (!unmounted && resultData.value) triggerRingAnimation(ringItems.value)
    })
    appStore.showSuccess(t('keyUsage.querySuccess'))
  } catch (err) {
    if (signal.aborted) return
    resultData.value = null
    stopAnimation()
    syncResetTimer()
    appStore.showError((err as Error).message || t('keyUsage.queryFailedRetry'))
  } finally {
    if (!signal.aborted) {
      request = null
      isQuerying.value = false
    }
  }
}

// ==================== Lifecycle ====================

function initTheme() {
  const savedTheme = localStorage.getItem('theme')
  if (savedTheme === 'dark' || (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    isDark.value = true
    document.documentElement.classList.add('dark')
  }
}

function formatResetTime(resetAt: string | null | undefined): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (!Number.isFinite(diff)) return ''
  if (diff < 60000) return t('keyUsage.resetNow')
  const time = days > 0
    ? t('keyUsage.daysHours', { days, hours })
    : hours > 0 ? t('keyUsage.hoursMinutes', { hours, minutes: mins }) : t('keyUsage.minutes', { minutes: mins })
  return t('keyUsage.resetAfter', { time })
}

function syncResetTimer() {
  if (resetTimer !== null) clearInterval(resetTimer)
  resetTimer = null
  if (unmounted || document.hidden || !ringItems.value.some(item => item.resetAt)) return
  now.value = new Date()
  resetTimer = setInterval(() => { now.value = new Date() }, 60000)
}

function onVisibilityChange() {
  syncResetTimer()
  if (document.hidden) showFinalMeters()
}

onMounted(() => {
  initTheme()
  if (!appStore.publicSettingsLoaded) {
    appStore.fetchPublicSettings()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  motion.addEventListener?.('change', showFinalMeters)
})

onUnmounted(() => {
  unmounted = true
  request?.abort()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  motion.removeEventListener?.('change', showFinalMeters)
  stopAnimation()
  if (resetTimer !== null) clearInterval(resetTimer)
})
</script>

<style scoped>
.lookup {
  --inset: var(--ag-g-15);
  --line: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent);
}
@media (min-width: 768px) { .lookup { --inset: var(--ag-g-24); } }
.lookup .ag-public-header, .lookup-main, .lookup > footer { padding-inline: var(--inset); }
.lookup-main { padding-block: var(--ag-g-39); }
.lookup-intro { text-wrap: balance; margin-bottom: var(--ag-g-24); }
.lookup-query { display: grid; gap: var(--ag-g-12); }
:root body .lookup-submit:not(#ag) { min-height: 48px; justify-content: center; }
@media (min-width: 560px) {
  .lookup-query { grid-template-columns: minmax(0, 1fr) auto; }
  :root body .lookup-submit:not(#ag) { min-width: 9rem; }
}
.lookup-note { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-wrap: pretty; }
.lookup-dates { display: grid; gap: var(--ag-g-9); margin-top: var(--ag-g-24); }
.lookup-dates > p { font-weight: 600; }
.lookup-custom { display: grid; gap: var(--ag-g-12); align-items: end; }
.lookup-custom label { display: grid; min-width: 0; gap: var(--ag-g-4); }
.lookup-custom input { width: 100%; min-width: 0; }
@media (min-width: 440px) {
  .lookup-custom { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lookup-custom > button { grid-column: 1 / -1; }
}
@media (min-width: 560px) {
  .lookup-custom { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; }
  .lookup-custom > button { grid-column: auto; }
}
.lookup-results {
  margin-top: var(--ag-g-24);
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}
.lookup-loading, .lookup-status, .lookup-meter { text-align: center; }
.lookup-content { display: grid; gap: var(--ag-g-24); grid-template-columns: minmax(0, 1fr); }
.lookup-status { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--ag-g-12); overflow-wrap: anywhere; }
.lookup-status span { border-inline-start: var(--line); padding-left: var(--ag-g-12); }
.lookup-meters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  gap: var(--ag-g-24) var(--ag-g-12);
}
.lookup-meter { display: flex; flex-direction: column; align-items: center; min-width: 0; gap: var(--ag-g-5); }
.lookup-meter h2, .lookup-detail dt { display: flex; align-items: center; gap: var(--ag-g-9); }
.lookup-meter h2 { font-size: var(--ag-type-body); font-weight: 600; }
.lookup-gauge { width: min(100%, 9.5rem); position: relative; }
.lookup-gauge svg { width: 100%; height: auto; }
.lookup-gauge > div { position: absolute; inset: 0; display: grid; place-content: center; }
.lookup-gauge strong, .lookup-balance { font-size: var(--ag-type-figure); }
.lookup-amount, .lookup-reset { max-width: 100%; }
.lookup-amount { display: flex; flex-wrap: wrap; justify-content: center; column-gap: 0.55em; }
.lookup-amount > span { white-space: nowrap; }
.lookup-reset { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.lookup-section { border-top: 1px solid var(--ag-ink); }
.lookup-section > h2, .lookup-heading { padding-block: var(--ag-g-15); }
.lookup-section h2 { font-size: var(--ag-type-title); font-weight: 600; }
.lookup-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ag-g-12); }
.lookup-detail { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--ag-g-5) var(--ag-g-15); border-top: var(--line); padding: var(--ag-g-12) 0; }
.lookup-detail dd { font-weight: 600; }
.lookup-detail dd { overflow-wrap: anywhere; }
@container (min-width: 17rem) and (max-width: 54rem) {
  .lookup-meters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lookup-meter:last-child:nth-child(odd) { grid-column: 1 / -1; }
}
@container (max-width: 25rem) {
  .lookup-meter h2 :deep(svg) { display: none; }
  .lookup-meter h2 { font-size: 14px; }
  .lookup-gauge { width: min(100%, 8rem); }
  .lookup-amount:not(.lookup-balance) { font-size: 14px; }
}
@media (prefers-reduced-motion: no-preference) {
  .progress-ring { transition: stroke-dashoffset 1s cubic-bezier(0.4, 0, 0.2, 1); }
}
</style>
