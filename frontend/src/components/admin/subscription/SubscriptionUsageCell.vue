<template>
  <div class="subscription-usage-cell" :data-period="window.period" :data-state="window.state">
    <!-- One block, read top to bottom from the column's start line (owner, 6 December: the bar sat "很尴尬地" in the
         middle of the row, apart from its figures): used / limit with the share used at the line's end, the bar across
         the whole column under them, then when the window resets. Every row's bar starts and ends at the same x. -->
    <div class="subscription-usage-cell__amount">
      <span data-test="usage-used">{{ window.used === null ? t('common.notAvailable') : formatSubscriptionMoney(window.used) }}</span>
      <span class="subscription-usage-cell__separator" aria-hidden="true">/</span>
      <span data-test="usage-limit">{{ limitLabel }}</span>
      <span v-if="percentText" class="subscription-usage-cell__percent" data-test="usage-percent" aria-hidden="true">{{ percentText }}</span>
    </div>
    <SubscriptionQuotaProgress :window="window" compact hide-label />
    <div class="subscription-usage-cell__window">
      <span v-if="resetText" class="subscription-usage-cell__reset">{{ resetText }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SubscriptionQuotaProgress from '@/components/common/SubscriptionQuotaProgress.vue'
import { formatSubscriptionMoney, type SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'

const props = defineProps<{
  window: SubscriptionQuotaWindow
  resetText?: string
}>()

const { t, locale } = useI18n()

const limitLabel = computed(() => {
  if (props.window.state === 'unlimited') return t('admin.subscriptions.unlimited')
  if (props.window.state === 'finite' && props.window.limit !== null) {
    return formatSubscriptionMoney(props.window.limit)
  }
  return t('common.notAvailable')
})

/** The share used, worded and rounded like the bar's own label; only when the bar can show a value. */
const percentText = computed(() => {
  const { period, state, used, limit } = props.window
  if (period !== 'weekly' || state !== 'finite' || used === null || limit === null
    || !Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return ''
  return t('subscriptionProgress.usedPercent', { percent: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(used / limit * 100) })
})
</script>

<style scoped>
.subscription-usage-cell {
  display: grid;
  /* One track the cell's own width: a longer figure never stretches this row's bar past the others (owner, 7 December
     2026: amount, progress and reset time stay aligned down the column). */
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ag-g-4, 4px);
  width: 100%;
  min-width: 0;
  text-align: left;
}

.subscription-usage-cell__amount {
  @apply flex items-baseline gap-1 whitespace-nowrap font-medium tabular-nums text-gray-900 dark:text-white;
  font-size: var(--ag-type-body, 15px);
  line-height: var(--ag-lead-body, 24px);
}

.subscription-usage-cell__separator {
  @apply font-normal text-gray-400 dark:text-gray-500;
}

.subscription-usage-cell__percent {
  @apply font-normal text-gray-600 dark:text-gray-300;
  margin-inline-start: auto;
  padding-inline-start: var(--ag-g-9, 9px);
  font-size: var(--ag-type-caption, 12px);
}

.subscription-usage-cell__window {
  @apply whitespace-nowrap tabular-nums text-gray-500 dark:text-gray-400;
  font-size: var(--ag-type-caption, 12px);
  min-height: var(--ag-lead-caption, 19px);
  line-height: var(--ag-lead-caption, 19px);
}
</style>
