<template>
  <div class="subscription-usage-cell" :data-period="window.period" :data-state="window.state">
    <!-- One block of three lines, the same height in every row (owner, 6 December: the bar sat apart from its figures): used and
         limit with the share at the line's end, the bar across the column under them, then when the window starts again. Every bar
         is as wide as its cell, however long the figure over it (owner, 7 December). An allowance without a limit has the hatched
         bar of the account page. -->
    <div class="subscription-usage-cell__amount">
      <span data-test="usage-used">{{ window.used === null ? t('common.notAvailable') : formatSubscriptionMoney(window.used) }}</span>
      <span class="subscription-usage-cell__separator" aria-hidden="true">/</span>
      <span data-test="usage-limit">{{ limitLabel }}</span>
      <span v-if="percentText" class="subscription-usage-cell__percent" data-test="usage-percent" aria-hidden="true">{{ percentText }}</span>
    </div>
    <div v-if="window.state === 'unlimited'" class="ag-meter" data-size="sm" data-state="unlimited" aria-hidden="true"><div class="ag-meter-track" /></div>
    <SubscriptionQuotaProgress v-else :window="window" compact hide-label />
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

/** The share used, rounded like the bar's own label; only when the bar can show a value. */
const percentText = computed(() => {
  const { period, state, used, limit } = props.window
  if (period !== 'weekly' || state !== 'finite' || used === null || limit === null
    || !Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return ''
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(used / limit * 100)}%`
})
</script>

<style scoped>
/* The block of a meter speaks in captions, on a card and in a row alike (a table cell would hand it its body size). */
.subscription-usage-cell { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: var(--ag-lead-caption) 8px var(--ag-lead-caption); row-gap: var(--ag-space-01); width: 100%; min-width: 0; font-variant-numeric: tabular-nums; }
:root body .subscription-usage-cell:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* One line: when two long sums need all of it the share leaves (it wraps out of sight), the bar under it says it already. */
.subscription-usage-cell__amount { display: flex; flex-wrap: wrap; grid-row: 1; align-items: baseline; column-gap: var(--ag-space-02); height: var(--ag-lead-caption); overflow: hidden; font-weight: 600; white-space: nowrap; }
.subscription-usage-cell__percent { margin-inline-start: auto; padding-inline-start: var(--ag-space-03); }
.subscription-usage-cell > :is(.ag-meter, .subscription-quota-progress) { grid-row: 2; }
.subscription-usage-cell__window { grid-row: 3; min-height: var(--ag-lead-caption); text-align: center; white-space: nowrap; color: color-mix(in srgb, currentColor var(--ag-ink-2-share, 72%), transparent); }
/* A row keeps the line of the reset, so that every row is as high as the next; a card without one ends at its bar. */
.data-card .subscription-usage-cell { grid-template-rows: var(--ag-lead-caption) 8px auto; }
.data-card .subscription-usage-cell__window:empty { min-height: 0; }
</style>
