<template>
  <div :class="{ 'ag-usage-window': detailed }">
    <!-- One room of the account's details: the window's name, its figure, its meter, when it recovers, what went through it. -->
    <template v-if="detailed">
      <div class="ag-usage-window-heading">
        <strong>{{ fullLabel }}<template v-if="remainingCapacity"> · {{ t('admin.accounts.usageWindow.remaining') }}</template></strong>
        <span class="ag-usage-window-reading" :data-tone="tone" :data-word="measurementAvailable || utilizationUnknown ? undefined : ''"><i v-if="tone === 'warn' || tone === 'crit'" class="badge" :class="tone === 'crit' ? 'badge-danger' : 'badge-warning'" aria-hidden="true"></i>{{ displayPercent }}</span>
      </div>
      <div
        v-if="measurementAvailable"
        class="ag-usage-meter"
        :data-tone="tone"
        role="progressbar"
        :aria-label="`${fullLabel} · ${t(remainingCapacity ? 'admin.accounts.usageWindow.remaining' : 'admin.accounts.usageWindow.used')}`"
        :aria-valuenow="Math.min(Math.max(utilization, 0), 100)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuetext="displayPercent"
      >
        <span :style="{ width: barWidth }"></span>
      </div>
      <div v-if="expiredMeasurement && validUtilization">
        {{ t('admin.accounts.usageWindow.lastReported', { percent: reportedPercent }) }}
      </div>
      <HelpTooltip :content="resetExplanation" :spaced="false" width-class="w-80">
        <template #trigger>
          <span class="ag-usage-recovery ag-usage-hint">{{ t('admin.accounts.usageWindow.automaticRecovery') }} <strong>{{ shouldShowResetTime ? formatResetTime : '—' }}</strong></span>
        </template>
      </HelpTooltip>
      <dl v-if="windowStats && (windowStats.requests > 0 || windowStats.tokens > 0)" class="ag-usage-stats">
        <div><dt>{{ t('admin.accounts.usageWindow.requests') }}</dt><dd>{{ formatRequests }}</dd></div>
        <div><dt>{{ t('admin.accounts.stats.tokens') }}</dt><dd>{{ formatTokens }}</dd></div>
        <div><dt>{{ t('usage.accountBilled') }}</dt><dd>¥{{ formatAccountCost }}</dd></div>
        <div v-if="windowStats.user_cost != null"><dt>{{ t('usage.userBilled') }}</dt><dd>¥{{ formatUserCost }}</dd></div>
        <div v-if="estimatedTotalCost != null" data-test="estimated-total-cost">
          <dt>
            <HelpTooltip :content="t('admin.accounts.usageWindow.estimatedTotalCostTooltip')" :spaced="false" width-class="w-80">
              <template #trigger><span class="ag-usage-hint">{{ t('admin.accounts.usageWindow.estimatedCostLabel') }}</span></template>
            </HelpTooltip>
          </dt>
          <dd>¥{{ cnyNumber(estimatedTotalCost, 2) }}</dd>
        </div>
      </dl>
    </template>
    <template v-else>
    <!-- Window stats row (above progress bar) -->
    <div
      v-if="windowStats && (windowStats.requests > 0 || windowStats.tokens > 0)"
      class="mb-0.5 flex items-center"
    >
      <div class="ag-readings text-xs text-gray-500 dark:text-gray-400">
        <span>
          {{ formatRequests }} {{ t('admin.accounts.requestUnit') }}
        </span>
        <span>
          {{ formatTokens }}
        </span>
        <span :title="t('usage.accountBilled')">
          A ¥{{ formatAccountCost }}
        </span>
        <span
          v-if="windowStats?.user_cost != null"

          :title="t('usage.userBilled')"
        >
          U ¥{{ formatUserCost }}
        </span>
        <span
          v-if="estimatedTotalCost != null"
          data-test="estimated-total-cost"

          :title="t('admin.accounts.usageWindow.estimatedTotalCostTooltip')"
        >
          {{ t('admin.accounts.usageWindow.estimatedTotalCost', { cost: cnyNumber(estimatedTotalCost) }) }}
        </span>
      </div>
    </div>

    <!-- Progress bar row -->
    <div class="flex items-center gap-1">
      <!-- Label badge: minimum width for compact labels, or capped/truncated auto mode. -->
      <span :class="[labelSizeClass, labelClass]">
        {{ label }}
      </span>

      <!-- Progress bar container -->
      <div v-if="measurementAvailable" class="h-1.5 w-8 shrink-0 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
        <div
          :class="['h-full transition-all duration-300', barClass]"
          :style="{ width: barWidth }"
        ></div>
      </div>

      <!-- Percentage -->
      <span :class="['w-[32px] shrink-0 text-right text-[10px] font-medium', textClass]">
        {{ displayPercent }}
      </span>

      <!-- Reset time -->
      <span v-if="shouldShowResetTime" class="shrink-0 text-[10px] text-gray-400">
        {{ formatResetTime }}
      </span>
    </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { cnyNumber } from '@/utils/currency'

import { computed, inject, onBeforeUnmount, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import type { WindowStats } from '@/types'
import { formatCompactNumber } from '@/utils/format'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import { accountUsageSummaryKey } from './usageSummary'

const props = withDefaults(
  defineProps<{
    label: string
    utilization: number // Percentage (0-100+)
    utilizationUnknown?: boolean
    resetsAt?: string | null
    color: 'indigo' | 'emerald' | 'purple' | 'amber'
    windowStats?: WindowStats | null
    estimatedTotalCost?: number | null
    showNowWhenIdle?: boolean
    remainingCapacity?: boolean
    /** A previous Claude quota window is not a measurement of the new window. */
    expireAtReset?: boolean
    /** fixed: 最小宽度居中徽章；auto: 限宽截断左对齐（监控页组合标签） */
    labelWidth?: 'fixed' | 'auto'
    detailed?: boolean
    precisePercent?: boolean
    /** The window's whole name in the details, where the label is a code that fits a row. */
    name?: string
  }>(),
  // Undefined, not false: without it a window follows the place it stands in (rooms in an account's details).
  { labelWidth: 'fixed', detailed: undefined }
)

const { t, locale } = useI18n()

const WINDOW_NAMES: Record<string, string> = {
  '5h': 'fiveHours', '7d': 'sevenDays', '7d S': 'sonnetWeek', '7d F': 'fableWeek', '24h': 'twentyFourHours',
  '1d': 'oneDay', '30d': 'thirtyDays', total: 'total', pro: 'proDay', flash: 'flashDay'
}
const fullLabel = computed(() => props.name ? props.name : WINDOW_NAMES[props.label] ? t(`admin.accounts.usageWindow.${WINDOW_NAMES[props.label]}`) : props.label)
// The row's column is called usage windows, so there the name is only the length or the model.
const shortLabel = computed(() => WINDOW_NAMES[props.label] ? t(`admin.accounts.usageWindow.short.${WINDOW_NAMES[props.label]}`) : props.label)
const resetExplanation = computed(() => {
  const timestamp = !props.utilizationUnknown && props.resetsAt ? new Date(props.resetsAt) : null
  const exactTime = timestamp && Number.isFinite(timestamp.getTime())
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'long' }).format(timestamp)
    : t('admin.accounts.usageWindow.notReported')
  return `${t('admin.accounts.usageWindow.recoveryHint')}\n${t('admin.accounts.usageWindow.recoveryTime', { time: exactTime })}`
})

// Reactive clock for countdown — only runs when a reset time is shown,
// to avoid creating many idle timers across large account lists.
const now = ref(new Date())
const { pause: pauseClock, resume: resumeClock } = useIntervalFn(
  () => {
    now.value = new Date()
  },
  60_000,
  { immediate: false },
)
if (props.resetsAt) resumeClock()
const refreshClockWhenVisible = () => {
  if (!document.hidden && props.resetsAt) now.value = new Date()
}
onMounted(() => document.addEventListener('visibilitychange', refreshClockWhenVisible))
onUnmounted(() => document.removeEventListener('visibilitychange', refreshClockWhenVisible))
watch(
  () => props.resetsAt,
  (val) => {
    if (val) {
      now.value = new Date()
      resumeClock()
    } else {
      pauseClock()
    }
  },
)

// Label background colors
const labelClass = computed(() => {
  const colors = {
    indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
    emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    purple: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
  }
  return colors[props.color]
})

// Keep short labels aligned, but let longer labels reserve space before the bar.
const labelSizeClass = computed(() =>
  props.labelWidth === 'auto'
    ? 'max-w-[72px] shrink-0 truncate rounded px-1 text-left text-[10px] font-medium'
    : 'min-w-[32px] shrink-0 whitespace-nowrap rounded px-1 text-center text-[10px] font-medium'
)

// Progress bar color based on utilization
const barClass = computed(() => {
  if (props.remainingCapacity) {
    if (props.utilization <= 20) {
      return 'bg-red-500'
    } else if (props.utilization <= 50) {
      return 'bg-amber-500'
    }
    return 'bg-green-500'
  }
  if (props.utilization >= 90) {
    return 'bg-red-500'
  } else if (props.utilization >= 75) {
    return 'bg-amber-500'
  } else {
    return 'bg-green-500'
  }
})

// Text color based on utilization
const textClass = computed(() => {
  if (props.remainingCapacity) {
    if (props.utilization <= 20) {
      return 'text-red-600 dark:text-red-400'
    } else if (props.utilization <= 50) {
      return 'text-amber-600 dark:text-amber-400'
    }
    return 'text-gray-600 dark:text-gray-400'
  }
  if (props.utilization >= 90) {
    return 'text-red-600 dark:text-red-400'
  } else if (props.utilization >= 75) {
    return 'text-amber-600 dark:text-amber-400'
  } else {
    return 'text-gray-600 dark:text-gray-400'
  }
})

/**
 * The window judged by the same thresholds as the compact bar's colours: good, warn from 75% used (or 50% left), crit
 * from 90% used (or 20% left). The detailed meter fills in that signal colour, so an admin sees at a glance which
 * accounts need attention (owner, 6 December: the bars were all ink). No measurement, no tone.
 */
const tone = computed<'good' | 'warn' | 'crit' | undefined>(() => {
  if (!measurementAvailable.value) return undefined
  const value = props.utilization
  if (props.remainingCapacity) return value <= 20 ? 'crit' : value <= 50 ? 'warn' : 'good'
  return value >= 90 ? 'crit' : value >= 75 ? 'warn' : 'good'
})

// Bar width (capped at 100%)
const barWidth = computed(() => {
  if (props.utilizationUnknown) return '0%'
  return `${Math.min(Math.max(props.utilization, 0), 100)}%`
})

const validUtilization = computed(() => !props.utilizationUnknown && Number.isFinite(props.utilization) && props.utilization >= 0)
const expiredMeasurement = computed(() => Boolean(
  props.expireAtReset && props.resetsAt && Date.parse(props.resetsAt) <= now.value.getTime()
))
const measurementAvailable = computed(() => validUtilization.value && !expiredMeasurement.value)

// API utilization is already a percentage; never rescale values below 1.
const reportedPercent = computed(() => {
  if (props.precisePercent && props.utilization > 0 && props.utilization < 100) {
    return props.utilization < 0.01 ? '<0.01%' : `${props.utilization.toFixed(2)}%`
  }
  const percent = Math.round(
    props.remainingCapacity
      ? Math.min(Math.max(props.utilization, 0), 100)
      : props.utilization
  )
  return percent > 999 ? '>999%' : `${percent}%`
})
const displayPercent = computed(() => {
  if (props.utilizationUnknown) return '—'
  if (!validUtilization.value) return t('admin.accounts.usageWindow.notReported')
  return expiredMeasurement.value ? t('usage.resetPending') : reportedPercent.value
})

const summaries = inject(accountUsageSummaryKey, null)
// Accounts use the same measurement layout for every provider, including nested quota cells.
const detailed = computed(() => props.detailed ?? summaries !== null)
const summaryId = useId()
summaries?.set(summaryId, computed(() => ({
  label: fullLabel.value,
  short: shortLabel.value,
  caption: t(props.remainingCapacity ? 'admin.accounts.usageWindow.remaining' : 'admin.accounts.usageWindow.used'),
  percent: displayPercent.value,
  utilization: measurementAvailable.value ? Math.min(Math.max(props.utilization, 0), 100) : null,
  load: measurementAvailable.value ? (props.remainingCapacity ? 100 - props.utilization : props.utilization) : null,
  tone: tone.value,
})))
onBeforeUnmount(() => summaries?.delete(summaryId))

const shouldShowResetTime = computed(() => {
  if (props.utilizationUnknown) return false
  if (props.resetsAt) return true
  return Boolean(props.showNowWhenIdle && props.utilization <= 0)
})

// Format reset time
const formatResetTime = computed(() => {
  if (!props.resetsAt) {
    // Idle rolling window without a known reset time: treat as immediately available.
    return props.showNowWhenIdle && props.utilization <= 0 ? t('usage.resetNow') : '-'
  }

  const date = new Date(props.resetsAt)
  const diffMs = date.getTime() - now.value.getTime()

  // resetsAt 已过期：utilization>0 说明后端窗口数据还没刷新（active poll 没回写），
  // 显示「待刷新」以区别于真正可用的「现在」。
  if (diffMs <= 0) {
    return props.expireAtReset || props.utilization > 0 ? t('usage.resetPending') : t('usage.resetNow')
  }

  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))

  if (diffHours >= 24) {
    const days = Math.floor(diffHours / 24)
    return `${days}d ${diffHours % 24}h`
  } else if (diffHours > 0) {
    return `${diffHours}h ${diffMins}m`
  } else {
    return `${diffMins}m`
  }
})

// Window stats formatters
const formatRequests = computed(() => {
  if (!props.windowStats) return ''
  return formatCompactNumber(props.windowStats.requests, { allowBillions: false })
})

const formatTokens = computed(() => {
  if (!props.windowStats) return ''
  return formatCompactNumber(props.windowStats.tokens)
})

const formatAccountCost = computed(() => {
  if (!props.windowStats) return '0.00'
  return cnyNumber(props.windowStats.cost)
})

const formatUserCost = computed(() => {
  if (!props.windowStats || props.windowStats.user_cost == null) return '0.00'
  return cnyNumber(props.windowStats.user_cost)
})

</script>
