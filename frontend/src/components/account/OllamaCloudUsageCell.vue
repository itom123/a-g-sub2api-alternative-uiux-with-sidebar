<template>
  <div v-if="state?.eligible" class="ag-usage-stack min-w-0 max-w-full" data-testid="ollama-cloud-usage-cell">
    <!-- legacy 模式：官方 5h / 7d 滚动窗口。credits 账号的官方 settings 页也会
         夹带窗口数据，但与月度信用池语义不符，按 mode 不渲染以免误导运营。 -->
    <div v-if="!isCredits && (snapshot?.data?.five_hour || snapshot?.data?.seven_day)" class="ag-usage-windows">
      <UsageProgressBar
        v-if="snapshot?.data?.five_hour"
        label="5h"
        :utilization="snapshot.data.five_hour.used_percent"
        :resets-at="snapshot.data.five_hour.reset_at"
        color="indigo"
        data-testid="ollama-cloud-five-hour"
      />
      <UsageProgressBar
        v-if="snapshot?.data?.seven_day"
        label="7d"
        :utilization="snapshot.data.seven_day.used_percent"
        :resets-at="snapshot.data.seven_day.reset_at"
        color="emerald"
        data-testid="ollama-cloud-seven-day"
      />
    </div>
    <!-- credits 模式：月度信用池已用进度（(pool-balance)/pool，clamp 0-100）。
         monthly_credit_usd 未录入或余额解析失败时不渲染，只显示原始余额文本。 -->
    <div v-if="creditsPoolUtilization !== null" class="ag-usage-windows">
      <UsageProgressBar
        :label="t('admin.accounts.ollamaCloud.monthlyPoolShort')"
        :name="t('admin.accounts.ollamaCloud.accountMode.credits')"
        :utilization="creditsPoolUtilization"
        color="amber"
        data-testid="ollama-cloud-monthly-pool"
      />
    </div>
    <p v-if="balanceText" class="ag-usage-band" data-testid="ollama-cloud-balance"><span>{{ t('admin.accounts.ollamaCloud.balance') }}</span> <strong>{{ balanceLabel }}</strong></p>
    <!-- Credits balances are sampled; retain their observed freshness. -->
    <p v-if="isCredits && snapshotTime" class="ag-usage-band" data-testid="ollama-cloud-snapshot-time"><span>{{ t('admin.accounts.ollamaCloud.updatedAt') }}</span> <span>{{ snapshotTime }}</span></p>
    <!-- What else the account's details know (today's traffic) stands over the button, which is the floor in every panel. -->
    <slot />
    <div v-if="state.configured" class="ag-floor" data-bleed>
      <button type="button" class="btn btn-secondary" :disabled="refreshing" data-testid="ollama-cloud-usage-query" @click="refreshUsage">
        <Icon v-if="refreshing" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('admin.accounts.usageWindow.activeQuery') }}
      </button>
    </div>
  </div>
  <div v-else class="ag-usage-stack">
    <!-- 不合格：展示后端原因码的可解释提示，而不是空白占位。 -->
    <p v-if="eligibleReasonLabel" class="ag-usage-band" data-tone="warn" data-testid="ollama-cloud-usage-ineligible">{{ eligibleReasonLabel }}</p>
    <p v-else class="ag-usage-band">—</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Account, OllamaCloudUsageState } from '@/types'
import { formatDateTime } from '@/utils/format'
import UsageProgressBar from './UsageProgressBar.vue'
import { useUsageNote } from './usageSummary'

const props = defineProps<{ account: Account }>()
const emit = defineEmits<{ updated: [state: OllamaCloudUsageState] }>()
const { t } = useI18n()
const state = ref(props.account.ollama_cloud_usage)
const refreshing = ref(false)
const snapshot = computed(() => state.value?.snapshot)
const isCredits = computed(() => state.value?.mode === 'ollama_credits')

// balance 是官方文本（如 "$12.00"），派生池进度需要数值：剥掉货币符号与
// 千分位后 parseFloat；解析不了返回 null（回落为只显示原始文本）。
const balanceNumber = computed<number | null>(() => {
  const raw = snapshot.value?.data?.balance
  if (!raw) return null
  let s = raw.trim()
  let sign = 1
  if (s.startsWith('-')) {
    sign = -1
    s = s.slice(1).trim()
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim()
  }
  s = s.replace(/^USD\s*/i, '').replace(/^\$\s*/, '').replace(/,/g, '').trim()
  if (!/^\d+(?:\.\d+)?$/.test(s)) return null
  const parsed = sign * Number.parseFloat(s)
  return Number.isFinite(parsed) ? parsed : null
})

// credits 模式的月度信用池已用百分比：(pool - balance) / pool，clamp 0-100。
const creditsPoolUtilization = computed<number | null>(() => {
  const pool = state.value?.monthly_credit_usd
  if (!isCredits.value || typeof pool !== 'number' || !Number.isFinite(pool) || pool <= 0 || balanceNumber.value === null) {
    return null
  }
  const used = ((pool - balanceNumber.value) / pool) * 100
  return Math.min(Math.max(used, 0), 100)
})

const balanceText = computed(() => snapshot.value?.data?.balance ?? '')
const balanceLabel = computed(() => {
  const pool = state.value?.monthly_credit_usd
  return isCredits.value && pool && pool > 0 ? `${balanceText.value} / $${pool}` : balanceText.value
})

const eligibleReasonLabel = computed(() => {
  const reason = state.value?.eligible_reason
  return reason ? t(`admin.accounts.ollamaCloud.eligibleReason.${reason}`) : ''
})

useUsageNote(() => Boolean(!state.value?.eligible && eligibleReasonLabel.value) && { text: t('admin.accounts.usageWindow.unavailable'), title: eligibleReasonLabel.value, tone: 'warn' })
useUsageNote(() => Boolean(state.value?.eligible && balanceText.value) && { text: t('admin.accounts.ollamaCloud.balance'), value: balanceText.value })

const snapshotTime = computed(() => {
  const raw = snapshot.value?.fetched_at
  if (!raw) return ''
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? raw : formatDateTime(date)
})

watch(() => props.account.ollama_cloud_usage, (next) => {
  state.value = next
})

const refreshUsage = async () => {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const next = await adminAPI.accounts.refreshOllamaCloudUsage(props.account.id)
    state.value = next
    emit('updated', next)
  } catch (error) {
    console.error('Failed to refresh Ollama Cloud usage:', error)
  } finally {
    refreshing.value = false
  }
}
</script>
