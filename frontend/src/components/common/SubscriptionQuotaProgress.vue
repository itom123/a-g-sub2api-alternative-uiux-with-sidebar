<template>
  <div
    v-if="progress"
    class="subscription-quota-progress"
    :class="{ 'subscription-quota-progress--compact': compact }"
    role="progressbar"
    :aria-label="t('subscriptionProgress.weeklyUsage')"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="progress.fill"
    :aria-valuetext="valueText"
  >
    <div class="subscription-quota-progress__track" aria-hidden="true">
      <span class="subscription-quota-progress__fill" :style="{ width: `${progress.fill}%` }" />
    </div>
    <span class="subscription-quota-progress__label" aria-hidden="true">{{ percentText }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatSubscriptionMoney, type SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'

const props = defineProps<{ window: SubscriptionQuotaWindow; compact?: boolean }>()
const { t, locale } = useI18n()
const progress = computed(() => {
  const { period, state, used, limit } = props.window
  if (period !== 'weekly' || state !== 'finite' || used === null || limit === null
    || !Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return null
  const percent = used / limit * 100
  if (!Number.isFinite(percent)) return null
  return { percent, fill: Math.min(percent, 100), used, limit }
})
const percentText = computed(() => t('subscriptionProgress.usedPercent', {
  percent: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(progress.value?.percent ?? 0)
}))
const valueText = computed(() => progress.value ? t('subscriptionProgress.usageAmounts', {
  used: formatSubscriptionMoney(progress.value.used),
  limit: formatSubscriptionMoney(progress.value.limit),
  percentage: percentText.value
}) : '')
</script>

<style scoped>
.subscription-quota-progress { display: flex; align-items: center; gap: 0.65rem; width: 100%; min-width: 0; font-size: 0.75rem; line-height: 1.5; font-variant-numeric: tabular-nums; }
.subscription-quota-progress__track { flex: 1; min-width: 0; height: 8px; overflow: hidden; border: 1px solid var(--ag-rule, currentColor); background: var(--ag-paper, #fff); }
.subscription-quota-progress__fill { display: block; height: 100%; background: var(--ag-ink, currentColor); }
.subscription-quota-progress__label { flex: 0 0 auto; min-width: 6.5em; text-align: right; white-space: nowrap; }
.subscription-quota-progress--compact { font-size: 0.6875rem; }
.subscription-quota-progress--compact .subscription-quota-progress__track { height: 6px; }
</style>
