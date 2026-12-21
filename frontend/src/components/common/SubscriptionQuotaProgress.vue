<template>
  <div
    v-if="progress"
    class="subscription-quota-progress"
    :class="{ 'subscription-quota-progress--compact': compact }"
    :data-tone="tone"
    role="progressbar"
    :aria-label="t('subscriptionProgress.weeklyUsage')"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="progress.fill"
    :aria-valuetext="valueText"
  >
    <!-- The weekly quota as the design system's meter (owner, 6 December: the bar was a plain ink line that needed "根据
         我们的新设计重新上色"): a framed paper track and a fill in the reading colour (purple), orange from 80% used and
         coral once the quota is spent. Only the fill is coloured; the label stays ink. The label can move out of the bar
         (`hide-label`) when the row already says the share, as the admin table's usage cell does. -->
    <div class="subscription-quota-progress__track" aria-hidden="true">
      <span class="subscription-quota-progress__fill" :style="{ width: `${progress.fill}%` }" />
    </div>
    <span v-if="!hideLabel" class="subscription-quota-progress__label" aria-hidden="true">{{ percentText }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatSubscriptionMoney, type SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'

const props = defineProps<{ window: SubscriptionQuotaWindow; compact?: boolean; hideLabel?: boolean }>()
const { t, locale } = useI18n()
const progress = computed(() => {
  const { period, state, used, limit } = props.window
  if (period !== 'weekly' || state !== 'finite' || used === null || limit === null
    || !Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return null
  const percent = used / limit * 100
  if (!Number.isFinite(percent)) return null
  return { percent, fill: Math.min(percent, 100), used, limit }
})
/** warn from 80% used, crit once the quota is spent; below that the fill is the plain reading colour. */
const tone = computed(() => {
  const percent = progress.value?.percent ?? 0
  return percent >= 100 ? 'crit' : percent >= 80 ? 'warn' : undefined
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
.subscription-quota-progress { display: flex; align-items: center; gap: var(--ag-g-9, 9px); width: 100%; min-width: 0; font-size: var(--ag-type-caption, 12px); line-height: var(--ag-lead-caption, 19px); font-variant-numeric: tabular-nums; }
.subscription-quota-progress__track { position: relative; flex: 1; min-width: 0; height: var(--ag-g-12, 12px); overflow: hidden; border: 1px solid var(--ag-rule, currentColor); background: var(--ag-paper, #fff); }
.subscription-quota-progress__fill { position: absolute; top: 0; bottom: 0; left: 0; background: var(--ag-series-1, currentColor); }
.subscription-quota-progress[data-tone='warn'] .subscription-quota-progress__fill { background: var(--ag-warn, currentColor); }
.subscription-quota-progress[data-tone='crit'] .subscription-quota-progress__fill { background: var(--ag-crit, currentColor); }
.subscription-quota-progress__label { flex: 0 0 auto; min-width: 6.5em; text-align: right; white-space: nowrap; }
.subscription-quota-progress--compact .subscription-quota-progress__track { height: var(--ag-g-9, 9px); }
</style>
