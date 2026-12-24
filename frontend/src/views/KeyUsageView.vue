<template>
  <DefineLookupField>
    <div class="lookup-field relative">
      <Icon name="lock" size="sm" aria-hidden="true" />
      <input
        id="lookup-key"
        v-model="apiKey"
        class="input"
        :aria-label="t('common.apiKeyField')"
        aria-describedby="lookup-note"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :autofocus="!resultData"
        :type="keyVisible ? 'text' : 'password'"
        @input="onKeyInput"
        @keydown.enter="!$event.isComposing && queryKey()"
      />
      <RevealButton v-model="keyVisible" aria-controls="lookup-key" :field="t('common.apiKeyField')" />
    </div>
  </DefineLookupField>

  <!-- The question is one sheet, like signing in (owner, 24 December 2026); the mark leads home. Once answered, the page
       is a report under the product's header, and the field stands at its head. -->
  <AuthLayout v-if="!resultData" :title="t('keyUsage.title')" :log="false" home="/home">
    <template #lead><LocaleSwitcher /></template>
    <div class="ag-auth-step" data-zone="observe" :aria-busy="isQuerying">
      <div class="ag-auth-step ag-auth-stage">
        <div class="ag-form ag-auth-body">
          <div class="ag-auth-solo">
            <label for="lookup-key" class="input-label">{{ t('common.apiKeyField') }}</label>
            <LookupField />
          </div>
          <p id="lookup-note" class="ag-auth-line">{{ t('keyUsage.privacyNote') }}</p>
        </div>
        <div class="ag-floor" data-bleed>
          <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('home.viewDocs') }}</a>
          <button type="button" class="btn btn-primary lookup-submit" :disabled="isQuerying" @click="queryKey()">
            {{ isQuerying ? t('keyUsage.querying') : t('keyUsage.query') }}
          </button>
        </div>
      </div>
      <!-- Under the floor, so the button that was pressed does not move. -->
      <p v-if="failure" role="alert" class="ag-auth-error">{{ failure }}</p>
      <span class="sr-only" role="status">{{ isQuerying ? t('keyUsage.querying') : '' }}</span>
    </div>
  </AuthLayout>

  <div v-else class="lookup" data-zone="observe">
    <!-- The visitor's header is the product's own: the mark on the left wall, the page's name on the axis of the frame below
         it, the tools on the right wall. -->
    <header class="ag-app-header ag-public-header">
      <div class="ag-header-content">
        <div class="ag-header-actions ag-header-lead">
          <router-link to="/home" class="lookup-home">
            <!-- The mark is the letters AG: no wordmark beside it (owner, 6 December 2026); the name stays for screen readers. -->
            <AgGlitchMark class="shrink-0" :size="36" :label="siteName" />
            <span class="sr-only">{{ siteName }}</span>
          </router-link>
        </div>
        <div class="ag-header-location min-w-0">
          <div class="ag-breadcrumb"><h1 class="ag-breadcrumb-page">{{ t('keyUsage.title') }}</h1></div>
        </div>
        <div class="ag-header-actions lookup-tools">
          <LocaleSwitcher />
          <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="lookup-tool" :title="t('home.viewDocs')" :aria-label="t('home.viewDocs')"><Icon name="book" size="md" /></a>
          <ThemeToggle />
        </div>
      </div>
    </header>

    <main class="lookup-main">
      <div class="ag-set">
        <!-- A title card over the answer: the field on the axis, what becomes of the key at the left, the act at the right. -->
        <section class="lookup-query ag-title-card" :aria-label="t('keyUsage.query')">
          <p id="lookup-note" class="lookup-note">{{ t('keyUsage.privacyNote') }}</p>
          <LookupField />
          <button type="button" class="btn btn-primary lookup-submit" :disabled="isQuerying || invalidDates" @click="queryKey()">
            {{ isQuerying ? t('keyUsage.querying') : t('keyUsage.query') }}
          </button>
          <span class="sr-only" role="status">{{ isQuerying ? t('keyUsage.querying') : '' }}</span>
        </section>

        <div class="lookup-results ag-sections" :aria-busy="isQuerying">
          <!-- What is left and the limits it is measured against are read together: one frame. -->
          <div class="lookup-quota">
            <section class="ag-star" aria-labelledby="lookup-remaining">
              <h2 id="lookup-remaining" class="account-caption">{{ t('keyUsage.remainingQuota') }}</h2>
              <p class="lookup-figure" :data-tone="remaining.tone" :style="{ '--ag-digits': remaining.text.length }"><span>{{ remaining.text }}</span></p>
              <p v-if="statusInfo" class="lookup-status" role="status">
                <span class="badge" :class="statusInfo.isActive ? 'badge-success' : 'badge-danger'">{{ statusInfo.statusText }}</span>
                <span v-for="fact in facts" :key="fact.label">{{ fact.label }} <strong>{{ fact.value }}</strong></span>
              </p>
            </section>

            <div v-if="meters.length" class="ag-rooms" :style="{ '--ag-rooms': meters.length }" :data-pair="meters.length % 2 ? undefined : ''" :data-stack="meters.length % 2 ? '' : undefined">
              <div v-for="(meter, index) in meters" :key="meter.title" class="lookup-meter ag-meter" :data-tone="meter.pct > 90 ? 'crit' : meter.pct > 70 ? 'warn' : undefined">
                <h2 class="account-caption">{{ meter.title }} · {{ t('keyUsage.used') }}</h2>
                <div role="meter" :aria-label="`${meter.title} · ${t('keyUsage.used')}`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="meter.pct">
                  <strong aria-hidden="true">{{ displayPcts[index] ?? 0 }}%</strong>
                  <div class="ag-meter-track" aria-hidden="true"><span class="ag-meter-fill" :style="{ width: `${ringAnimated ? meter.pct : 0}%` }" /></div>
                </div>
                <p class="lookup-amount"><strong>{{ meter.amount }}</strong> / {{ meter.limit }}</p>
                <p v-if="meter.resetAt" class="account-caption">{{ formatResetTime(meter.resetAt) }}</p>
              </div>
            </div>
          </div>

          <!-- One ledger folded on the axis: what is counted in the middle, today on its left, all time on its right -->
          <SetSection v-if="statRows.length" :title="t('keyUsage.tokenStats')" :level="2" bare>
            <template #left><span class="ag-title-word">{{ t('keyUsage.dateRangeToday') }}</span></template>
            <template #right><span class="ag-title-word">{{ t('keyUsage.allTime') }}</span></template>
            <div class="ag-sections lookup-part">
              <dl class="lookup-stats">
                <div v-for="row in statRows" :key="row.label">
                  <dt>{{ row.label }}</dt>
                  <dd><span class="sr-only">{{ t('keyUsage.dateRangeToday') }} </span>{{ row.today }}</dd>
                  <dd><span class="sr-only">{{ t('keyUsage.allTime') }} </span>{{ row.total }}</dd>
                </div>
              </dl>
              <dl class="ag-rooms ag-figures lookup-pace">
                <div v-for="cell in paceCells" :key="cell.label"><dt>{{ cell.label }}</dt><dd>{{ cell.value }}</dd></div>
              </dl>
            </div>
          </SetSection>

          <SetSection v-if="showDailyUsage" :title="t('keyUsage.dailyDetail')" :level="2" bare>
            <div class="ag-sections lookup-part">
              <div class="ag-rooms" style="--ag-rooms: 3" role="group" :aria-label="t('keyUsage.dailyDetail')">
                <button
                  v-for="option in dailyUsageOptions"
                  :key="option.value"
                  type="button"
                  class="ag-choice"
                  :aria-pressed="dailyUsageDays === option.value"
                  :disabled="isQuerying || invalidDates"
                  @click="setDailyUsageDays(option.value)"
                ><span class="ag-choice-label">{{ option.label }}</span></button>
              </div>
              <KeyUsageBreakdown v-if="dailyUsageRows.length" :rows="dailyUsageRows" by="date" :label="t('keyUsage.dailyDetail')" />
              <EmptyState v-else :title="t('keyUsage.noDailyUsage')" />
            </div>
          </SetSection>

          <SetSection :title="t('keyUsage.modelStats')" :level="2" bare>
            <div class="ag-sections lookup-part">
              <div class="lookup-dates ag-rooms" style="--ag-rooms: 4" role="group" :aria-label="t('keyUsage.dateRange')">
                <button
                  v-for="range in dateRanges"
                  :key="range.key"
                  type="button"
                  class="ag-choice"
                  :aria-pressed="currentRange === range.key"
                  :disabled="isQuerying"
                  @click="setDateRange(range.key)"
                ><span class="ag-choice-label">{{ range.label }}</span></button>
              </div>
              <div v-if="currentRange === 'custom'" class="lookup-custom ag-tool-room">
                <label>
                  <span class="sr-only">{{ t('dates.startDate') }}</span>
                  <input v-model="customStartDate" type="date" class="input" :title="t('dates.startDate')" :disabled="isQuerying"
                         :aria-invalid="invalidDates || undefined" :aria-describedby="invalidDates ? 'lookup-invalid' : undefined" />
                </label>
                <label>
                  <span class="sr-only">{{ t('dates.endDate') }}</span>
                  <input v-model="customEndDate" type="date" class="input" :title="t('dates.endDate')" :disabled="isQuerying"
                         :aria-invalid="invalidDates || undefined" :aria-describedby="invalidDates ? 'lookup-invalid' : undefined" />
                </label>
                <button type="button" class="btn btn-primary" :disabled="isQuerying || invalidDates" @click="queryKey()">{{ t('keyUsage.apply') }}</button>
              </div>
              <p v-if="invalidDates" id="lookup-invalid" class="lookup-invalid input-error-text" role="alert">{{ t('keyUsage.invalidRange') }}</p>
              <p v-else-if="currentRange !== 'today'" class="lookup-period">{{ appliedPeriod }}</p>
              <KeyUsageBreakdown v-if="modelStats.length" :rows="modelStats" by="model" :label="t('keyUsage.modelStats')" />
              <EmptyState v-else :title="t('common.noData')" />
            </div>
          </SetSection>
        </div>
      </div>
    </main>

    <footer class="lookup-foot">© {{ currentYear }} {{ siteName }} · {{ t('auth.terminal.rights') }}</footer>
  </div>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { AuthLayout } from '@/components/layout'
import EmptyState from '@/components/common/EmptyState.vue'
import SetSection from '@/components/common/SetSection.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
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
import { buildGatewayUrl } from '@/api/client'
import { formatDateLocalInput } from '@/utils/format'
import { sanitizeUrl } from '@/utils/url'
import { DEFAULT_SITE_NAME } from '@/utils/branding'

const { t, locale } = useI18n()
const appStore = useAppStore()
// One field for the sheet that asks and the report that answers.
const [DefineLookupField, LookupField] = createReusableTemplate()
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))

// ==================== Site Settings (same as HomeView) ====================

const siteName = computed(() => appStore.cachedPublicSettings?.site_name || appStore.siteName || DEFAULT_SITE_NAME)
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))

const currentYear = computed(() => new Date().getFullYear())

// ==================== Key Query State ====================

const apiKey = ref('')
const keyVisible = ref(false)
const isQuerying = ref(false)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const resultData = shallowRef<any>(null)
// Why the last question had no answer; it stays on the sheet until the next one.
const failure = ref('')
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

// ==================== Meters: the figures count up as the bars fill ====================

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
  resetAt?: string | null
}

function stopAnimation() {
  if (frame !== null) cancelAnimationFrame(frame)
  if (delay !== null) clearTimeout(delay)
  frame = delay = null
}

function showFinalMeters() {
  stopAnimation()
  ringAnimated.value = true
  displayPcts.value = meters.value.map(item => item.pct)
}

function triggerRingAnimation(items: RingItem[]) {
  stopAnimation()
  if (motion.matches || document.hidden || !items.length) {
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
      items.push({ title: t('keyUsage.totalQuota'), pct, amount: money(data.quota.used), limit: money(data.quota.limit) })
    }
    if (data.rate_limits) {
      const windowLabels: Record<string, string> = { '5h': t('keyUsage.limit5h'), '1d': t('keyUsage.limitDaily'), '7d': t('keyUsage.limit7d') }
      for (const rl of data.rate_limits) {
        const pct = rl.limit > 0 ? Math.min(Math.round((rl.used / rl.limit) * 100), 100) : 0
        items.push({
          title: windowLabels[rl.window] || rl.window,
          pct,
          amount: money(rl.used), limit: money(rl.limit),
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
          items.push({ title: l.label, pct, amount: money(l.usage), limit: money(l.limit) })
        }
      }
    }
    if (!data.subscription && data.balance != null) {
      items.push({ title: t('keyUsage.walletBalance'), pct: 0, amount: money(data.balance), isBalance: true })
    }
  }

  return items
})

// A balance is the star's own figure; only limits are measured.
const meters = computed(() => ringItems.value.filter(item => !item.isBalance))

// The page's one figure: what is left to spend, and whether that is little.
const remaining = computed<{ text: string; tone?: 'warn' | 'crit' }>(() => {
  const data = resultData.value
  const weekly = data?.subscription
  const left = data?.mode === 'quota_limited' ? data.quota?.remaining
    : weekly ? (weekly.weekly_limit_usd > 0 ? Math.max(0, weekly.weekly_limit_usd - weekly.weekly_usage_usd) : null)
      : data?.remaining ?? data?.balance
  if (left == null) return { text: '—' }
  const low = data.mode === 'quota_limited' ? left < data.quota.limit * 0.1 : left < 10
  return { text: money(left), tone: left <= 0 ? 'crit' : low ? 'warn' : undefined }
})

// What the figure belongs to and until when, on the status line below it.
const facts = computed(() => {
  const data = resultData.value
  if (!data) return []
  const rows: Array<{ label: string; value: string }> = []
  if (data.mode === 'quota_limited') {
    rows.push({ label: t('keyUsage.billingType'), value: statusInfo.value?.label ?? '' })
    if (data.expires_at) {
      const daysLeft = data.days_until_expiry
      // Chinese brackets bring their own space.
      const gap = locale.value === 'zh' ? '' : ' '
      const suffix = daysLeft == null ? '' : daysLeft > 0 ? gap + t('keyUsage.daysLeft', { days: daysLeft }, daysLeft) : daysLeft === 0 ? gap + t('keyUsage.todayExpires') : ''
      rows.push({ label: t('keyUsage.expiresAt'), value: formatDate(data.expires_at) + suffix })
    }
    return rows
  }
  // 订阅功能关闭后这一行只会是「钱包余额」，标签改用不带「订阅」字样的「计费方式」。
  rows.push({ label: subscriptionFeatureEnabled.value ? t('keyUsage.subscriptionType') : t('keyUsage.billingType'), value: data.planName || t('keyUsage.walletBalance') })
  if (data.subscription?.expires_at) rows.push({ label: t('keyUsage.subscriptionExpires'), value: formatDate(data.subscription.expires_at) })
  return rows
})

const statRows = computed(() => {
  const usage = resultData.value?.usage
  if (!usage) return []
  const today = usage.today || {}, total = usage.total || {}
  const count = (label: string, key: string) => ({ label: t(label), today: fmtNum(today[key]), total: fmtNum(total[key]) })
  return [
    { label: t('keyUsage.cost'), today: money(today.actual_cost), total: money(total.actual_cost) },
    count('keyUsage.requests', 'requests'),
    count('keyUsage.totalTokens', 'total_tokens'),
    count('keyUsage.inputTokens', 'input_tokens'),
    count('keyUsage.outputTokens', 'output_tokens'),
    count('keyUsage.cacheWriteTokens', 'cache_creation_tokens'),
    count('keyUsage.cacheReadTokens', 'cache_read_tokens'),
  ]
})
const paceCells = computed(() => {
  const usage = resultData.value?.usage
  if (!usage) return []
  return [
    { label: t('keyUsage.rpmTpm'), value: `${fmtNum(usage.rpm || 0)} / ${fmtNum(usage.tpm || 0)}` },
    { label: t('keyUsage.avgDuration'), value: usage.average_duration_ms ? `${fmtNum(Math.round(usage.average_duration_ms))} ms` : '—' },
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
  total_tokens?: number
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
  if (value == null || value < 0) return '—'
  return formatCny(Number(value))
}

function fmtNum(val: number | null | undefined): string {
  if (val == null) return '—'
  return val.toLocaleString()
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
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
  failure.value = ''
  resultData.value = null
  currentRange.value = 'today'
  customStartDate.value = customEndDate.value = ''
  stopAnimation()
  syncResetTimer()
}

/** Typing over an answer brings the sheet back: its field takes the keyboard and the caret. */
function onKeyInput(event: Event) {
  const answered = Boolean(resultData.value)
  const caret = (event.target as HTMLInputElement).selectionStart
  clearResults()
  if (answered) nextTick(() => {
    const field = document.getElementById('lookup-key') as HTMLInputElement | null
    field?.focus()
    field?.setSelectionRange(caret, caret)
  })
}

/** A control is off while it waits, and the sheet gives way to the report: the keyboard comes back to the control that asked. */
function returnKeyboard(asked: HTMLElement | null) {
  const reader = document.activeElement
  if (unmounted || !asked || asked === document.body || (reader && reader !== document.body)) return
  const control = asked.isConnected ? asked : document.querySelector<HTMLElement>(asked.id ? `#${asked.id}` : '.lookup-submit')
  control?.focus({ preventScroll: true })
}

async function queryKey() {
  if (isQuerying.value || invalidDates.value) return
  const key = apiKey.value.trim()
  if (!key) {
    appStore.showInfo(t('keyUsage.enterApiKey'))
    return
  }

  const asked = document.activeElement as HTMLElement | null
  isQuerying.value = true
  failure.value = ''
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
    syncResetTimer()
    nextTick(() => {
      if (!unmounted && resultData.value) triggerRingAnimation(meters.value)
    })
  } catch (err) {
    if (signal.aborted) return
    resultData.value = null
    stopAnimation()
    syncResetTimer()
    failure.value = (err as Error).message || t('keyUsage.queryFailedRetry')
    appStore.showError(failure.value)
  } finally {
    if (!signal.aborted) {
      request = null
      isQuerying.value = false
      nextTick(() => returnKeyboard(asked))
    }
  }
}

// ==================== Lifecycle ====================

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
.lookup { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; grid-template-columns: minmax(0, 1fr); min-height: 100dvh; background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.lookup > header { position: sticky; top: 0; z-index: 30; border-bottom: 1px solid var(--ag-rule); }
:root body .lookup .ag-header-content:not(#ag), .lookup-main { width: 100%; max-width: calc(var(--ag-set-limit) + 2 * var(--ag-margin)); margin-inline: auto; padding-inline: var(--ag-margin); }
:root body .lookup .ag-header-content:not(#ag) { height: 100%; }
/* The last mark ends on the frame's own edge, not its square. */
.lookup-tools { margin-inline-end: calc((var(--ag-icon-control) - var(--ag-control)) / 2); }
.lookup-home { display: inline-flex; align-items: center; min-height: var(--ag-control); }
.lookup-tools { display: flex; align-items: center; justify-content: flex-end; }
:root body .lookup-tools > .lookup-tool:not(#ag), :root body .lookup-tools > .ag-theme-toggle:not(#ag) { display: inline-flex; align-items: center; justify-content: center; width: var(--ag-control); min-width: var(--ag-control); height: var(--ag-control); padding: 0; border: 0 !important; background: transparent !important; color: var(--ag-ink) !important; }
.lookup-main { padding-block: var(--ag-margin); }
.lookup-foot { padding: var(--ag-space-04) var(--ag-margin); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent) !important; }

/* The question's field: its lock and its eye are twins, each in the middle of 40px at its wall; what is typed stands between
   them on the axis. */
.lookup-field > svg { position: absolute; z-index: 1; top: 50%; left: calc((var(--ag-control) - var(--ag-icon-control)) / 2); pointer-events: none; transform: translateY(-50%); }
:root body .lookup-field > input.input:not(#ag):not(#ag) { width: 100%; padding-inline: var(--ag-space-09); text-align: center; }
/* Over the answer: note, field and button, controls of one set 8px apart. */
.lookup-query.ag-title-card { column-gap: var(--ag-gap-set); }
.lookup-query.ag-title-card > .lookup-field { grid-column: 2; grid-row: 1; }
.lookup-query.ag-title-card > .lookup-submit { grid-column: 3; grid-row: 1; justify-content: center; }
:root body .lookup-note:not(#ag) { grid-column: 1; grid-row: 1; margin: 0; padding-inline: var(--ag-space-05); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }

/* The answer */
.lookup-results { font-variant-numeric: tabular-nums; }
/* Under its title the ledger begins with a line, like the shared parts; the bar of a chosen range lies on that line. */
.lookup-stats { border-top: 1px solid var(--ag-wall) !important; }
:root body .lookup-part > .ag-rooms > .ag-choice:not(#ag):not(#ag)::before { inset: -1px 0 auto; }
:root body .lookup-quota:not(#ag):not(#ag) { display: grid; gap: var(--ag-gap-wall); background: var(--ag-wall); }
.lookup-quota > .ag-star { background: var(--ag-paper); }
:root body .lookup-figure:not(#ag) { width: 100%; margin: 0; container-type: inline-size; font-weight: 600; line-height: var(--ag-lead-display); }
:root body .lookup-figure > span:not(#ag) { font-size: clamp(var(--ag-type-title), 160cqi / var(--ag-digits), var(--ag-type-display)); white-space: nowrap; }
:root body .lookup-figure[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .lookup-figure[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .lookup-status:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-space-02) var(--ag-space-06); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.lookup-meter { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-pad-room); text-align: center; }
.lookup-meter > [role='meter'] { display: grid; gap: var(--ag-space-03); width: 100%; }
/* A limit that stands alone keeps the measure of the star's own meters: from the first quarter line to the third. */
@media (min-width: 768px) { .lookup-meter:only-child > [role='meter'] { width: 50%; } }
:root body .lookup-meter > [role='meter'] > strong:not(#ag) { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); }
:root body .lookup-amount:not(#ag) { max-width: 100%; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
.lookup-stats { display: grid; margin: 0; }
/* A table's own order: the first figure on the frame's left line under "today", the last on its right line under "all time",
   the name on the axis between them. */
.lookup-stats > div { display: grid; grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); align-items: center; min-height: var(--ag-band); text-align: center; }
.lookup-stats > div + div { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.lookup-stats dt { grid-column: 2; grid-row: 1; }
.lookup-stats dd { grid-row: 1; min-width: 0; margin: 0; padding: 0 var(--ag-pad-room); font-weight: 600; overflow-wrap: anywhere; }
.lookup-stats dd:nth-of-type(1) { grid-column: 1; text-align: start; }
.lookup-stats dd:nth-of-type(2) { grid-column: 3; text-align: end; }
:root body .lookup-pace dd:not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
:root body .lookup .btn:disabled:not(#ag) { opacity: 1 !important; }
:root body .lookup-custom input.input:not(#ag):not(#ag) { display: block; text-align: center; }
/* One line of words makes a band of 48. */
:root body .lookup-period:not(#ag), :root body .lookup-invalid:not(#ag):not(#ag) { margin: 0; padding: var(--ag-space-05); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* A quarter is too narrow for the note on a tablet or a phone: note, field and button stand one under the other. */
@media (max-width: 1023px) {
  :root body .lookup-query.ag-title-card:not(#ag) { grid-template-columns: minmax(0, 1fr); row-gap: var(--ag-gap-set); }
  :root body .lookup-query.ag-title-card > *:not(#ag):not(.sr-only) { grid-column: 1; grid-row: auto; }
}
@media (max-width: 767px) {
  :root body .lookup-figure:not(#ag) { line-height: var(--ag-lead-display); }
  :root body .lookup-custom.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .lookup-custom > .btn:not(#ag) { grid-column: 1 / -1 !important; }
  /* The name of a count takes the line, its two figures share the next. */
  .lookup-stats > div { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--ag-space-03) 0; }
  .lookup-stats dt { grid-column: 1 / -1; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
  .lookup-stats dd { grid-row: 2; }
  .lookup-stats dd:nth-of-type(2) { grid-column: 2; }
}
@media (prefers-reduced-motion: no-preference) { .ag-meter-fill { transition: width var(--ag-slow-02) var(--ag-ease); } }
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .lookup-note:not(#ag), :root:lang(zh) body .lookup-meter > .account-caption:not(#ag), :root:lang(zh) body .lookup-invalid:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
