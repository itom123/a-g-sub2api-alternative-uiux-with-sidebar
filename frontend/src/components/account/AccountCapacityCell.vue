<template>
  <div class="ag-account-capacity" data-testid="account-capacity">
    <!-- A row holds two readings: what is running, and the limit that is nearest. The others wait in the hint of the second
         line; a card has the room to show them all. -->
    <CapacityReading
      v-for="(limit, index) in limits"
      :key="limit.kind"
      :kind="limit.kind"
      :current="limit.current"
      :max="limit.max"
      :stop-at="limit.stopAt"
      :tooltip="index === 1 ? [limit.tooltip, ...folded].filter(Boolean).join('\n') : limit.tooltip"
      :data-rest="index > 1 ? '' : undefined"
    />
  </div>
</template>

<script setup lang="ts">
import CapacityReading from '@/components/common/CapacityReading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { formatCny, groupReading } from '@/utils/currency'

const props = defineProps<{
  account: Account
}>()

const { t } = useI18n()

const isAnthropicOAuthOrSetupToken = computed(() =>
  props.account.platform === 'anthropic' &&
  (props.account.type === 'oauth' || props.account.type === 'setup-token')
)

const showWindowCost = computed(() =>
  isAnthropicOAuthOrSetupToken.value &&
  props.account.window_cost_limit != null &&
  props.account.window_cost_limit > 0
)

const currentWindowCost = computed(() => props.account.current_window_cost ?? 0)

const windowStop = computed(() =>
  (props.account.window_cost_limit ?? 0) + (props.account.window_cost_sticky_reserve || 10)
)

const windowCostTooltip = computed(() => {
  if (!showWindowCost.value) return ''
  const current = currentWindowCost.value
  const limit = props.account.window_cost_limit || 0
  if (current >= windowStop.value) return t('admin.accounts.capacity.windowCost.blocked')
  if (current >= limit) return t('admin.accounts.capacity.windowCost.stickyOnly')
  return ''
})

// ====== 会话限制 ======
const showSessionLimit = computed(() =>
  isAnthropicOAuthOrSetupToken.value &&
  props.account.max_sessions != null &&
  props.account.max_sessions > 0
)

const activeSessions = computed(() => props.account.active_sessions ?? 0)

const sessionLimitTooltip = computed(() => {
  if (!showSessionLimit.value) return ''
  const current = activeSessions.value
  const max = props.account.max_sessions || 0
  const idle = props.account.session_idle_timeout_minutes || 5
  if (current >= max) return t('admin.accounts.capacity.sessions.full', { idle })
  return t('admin.accounts.capacity.sessions.normal', { idle })
})

// ====== RPM ======
const showRpmLimit = computed(() =>
  isAnthropicOAuthOrSetupToken.value &&
  props.account.base_rpm != null &&
  props.account.base_rpm > 0
)

const currentRPM = computed(() => props.account.current_rpm ?? 0)
const rpmStrategy = computed(() => props.account.rpm_strategy || 'tiered')

const rpmBuffer = computed(() => {
  const base = props.account.base_rpm || 0
  return props.account.rpm_sticky_buffer ?? (base > 0 ? Math.max(1, Math.floor(base / 5)) : 0)
})

const rpmStop = computed(() => rpmStrategy.value === 'tiered'
  ? (props.account.base_rpm ?? 0) + rpmBuffer.value
  : Infinity
)

const rpmTooltip = computed(() => {
  if (!showRpmLimit.value) return ''
  const current = currentRPM.value
  const base = props.account.base_rpm ?? 0
  const buffer = rpmBuffer.value
  if (rpmStrategy.value === 'tiered') {
    if (current >= rpmStop.value) return t('admin.accounts.capacity.rpm.tieredBlocked', { buffer })
    if (current >= base) return t('admin.accounts.capacity.rpm.tieredStickyOnly', { buffer })
    if (current >= base * 0.8) return t('admin.accounts.capacity.rpm.tieredWarning')
    return t('admin.accounts.capacity.rpm.tieredNormal')
  } else {
    if (current >= base) return t('admin.accounts.capacity.rpm.stickyExemptOver')
    if (current >= base * 0.8) return t('admin.accounts.capacity.rpm.stickyExemptWarning')
    return t('admin.accounts.capacity.rpm.stickyExemptNormal')
  }
})

const isQuotaEligible = computed(() => supportsAccountQuota(props.account.type))

const showDailyQuota = computed(() =>
  isQuotaEligible.value && props.account.quota_daily_limit != null && props.account.quota_daily_limit > 0
)
const showWeeklyQuota = computed(() =>
  isQuotaEligible.value && props.account.quota_weekly_limit != null && props.account.quota_weekly_limit > 0
)
const showTotalQuota = computed(() =>
  isQuotaEligible.value && props.account.quota_limit != null && props.account.quota_limit > 0
)

interface Limit {
  kind: 'concurrency' | 'sessions' | 'rpm' | 'windowCost' | 'daily' | 'weekly' | 'total'
  current: number
  max: number
  stopAt?: number
  tooltip?: string
}
const load = (limit: Limit) => limit.current / (limit.stopAt && Number.isFinite(limit.stopAt) ? limit.stopAt : limit.max)
/** What is running first; then the limits, the nearest one first. */
const limits = computed<Limit[]>(() => {
  const { account } = props
  const others: Array<Limit | false> = [
    showWindowCost.value && { kind: 'windowCost', current: currentWindowCost.value, max: account.window_cost_limit!, stopAt: windowStop.value, tooltip: windowCostTooltip.value },
    showSessionLimit.value && { kind: 'sessions', current: activeSessions.value, max: account.max_sessions!, tooltip: sessionLimitTooltip.value },
    showRpmLimit.value && { kind: 'rpm', current: currentRPM.value, max: account.base_rpm!, stopAt: rpmStop.value, tooltip: rpmTooltip.value },
    showDailyQuota.value && { kind: 'daily', current: account.quota_daily_used ?? 0, max: account.quota_daily_limit! },
    showWeeklyQuota.value && { kind: 'weekly', current: account.quota_weekly_used ?? 0, max: account.quota_weekly_limit! },
    showTotalQuota.value && { kind: 'total', current: account.quota_used ?? 0, max: account.quota_limit! },
  ]
  return [
    { kind: 'concurrency', current: account.current_concurrency ?? 0, max: account.concurrency },
    ...others.filter((limit): limit is Limit => Boolean(limit)).sort((a, b) => load(b) - load(a)),
  ]
})
const figure = (limit: Limit, value: number) => (['windowCost', 'daily', 'weekly', 'total'].includes(limit.kind) ? groupReading(formatCny(value)) : String(value))
const folded = computed(() => limits.value.slice(2).flatMap((limit) => [
  `${t('admin.accounts.capacity.labels.' + limit.kind)} ${figure(limit, limit.current)} / ${figure(limit, limit.max)}`,
  ...(limit.tooltip ? [limit.tooltip] : []),
]))
</script>

<style scoped>
.ag-account-capacity { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; min-width: 0; }
td .ag-account-capacity > [data-rest] { display: none; }
/* The nearest limit is the second line of its cell: a caption, as high as the second lines beside it. */
:root body td .ag-account-capacity > :nth-child(2):not(#ag):not(#ag):not(#ag), :root body td .ag-account-capacity > :nth-child(2) :deep(*:not(#ag):not(#ag):not(#ag)) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body td .ag-account-capacity > :nth-child(2):not([data-tone]):not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ag-account-capacity :deep(.capacity-detail:not(#ag)) { min-height: 0; }
/* A mark that is a word stands a step from its sum. Sums wider than the column stay on its axis. */
.ag-account-capacity > :is([data-capacity='daily'], [data-capacity='weekly']) { column-gap: var(--ag-space-02); }
td .ag-account-capacity > * { max-width: none; }
/* On a card the readings have the size of every other value and stand on one pitch, those with a hint and those without. */
.data-card .ag-account-capacity { justify-items: start; }
:root body .data-card .ag-account-capacity > *:not(#ag) { min-height: 24px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
</style>
