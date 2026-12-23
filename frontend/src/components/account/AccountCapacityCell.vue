<template>
  <div class="flex min-w-0 flex-col gap-1">
    <CapacityReading kind="concurrency" :current="account.current_concurrency ?? 0" :max="account.concurrency" />
    <CapacityReading
      v-if="showWindowCost"
      kind="windowCost"
      :current="currentWindowCost"
      :max="account.window_cost_limit!"
      :stop-at="windowStop"
      :tooltip="windowCostTooltip"
    />
    <CapacityReading
      v-if="showSessionLimit"
      kind="sessions"
      :current="activeSessions"
      :max="account.max_sessions!"
      :tooltip="sessionLimitTooltip"
    />
    <CapacityReading
      v-if="showRpmLimit"
      kind="rpm"
      :current="currentRPM"
      :max="account.base_rpm!"
      :stop-at="rpmStop"
      :tooltip="rpmTooltip"
      :suffix="rpmStrategyTag"
    />
    <CapacityReading
      v-if="showDailyQuota"
      kind="daily"
      :current="account.quota_daily_used ?? 0"
      :max="account.quota_daily_limit!"
    />
    <CapacityReading
      v-if="showWeeklyQuota"
      kind="weekly"
      :current="account.quota_weekly_used ?? 0"
      :max="account.quota_weekly_limit!"
    />
    <CapacityReading
      v-if="showTotalQuota"
      kind="total"
      :current="account.quota_used ?? 0"
      :max="account.quota_limit!"
    />
  </div>
</template>

<script setup lang="ts">
import CapacityReading from '@/components/common/CapacityReading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'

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
  return t('admin.accounts.capacity.windowCost.normal')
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
const rpmStrategyTag = computed(() => rpmStrategy.value === 'sticky_exempt' ? '[S]' : '[T]')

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
</script>
