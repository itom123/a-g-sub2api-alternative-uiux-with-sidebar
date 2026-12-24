<template>
  <!-- Your plans, side by side in equal rooms. Every room has the same four lines at the same heights, so an uncapped
       plan (hatched bar) and a capped one read as twins. The page's own refresh reloads them too. -->
  <section
    v-if="featureEnabled && visible"
    class="dashboard-subscriptions ag-rooms"
    data-stack
    :style="{ '--ag-rooms': columns }"
    data-testid="dashboard-subscriptions"
    :aria-label="t('subscriptionProgress.title')"
    :aria-busy="subscriptionStore.loading"
  >
    <p v-if="subscriptionStore.error" role="status" class="dashboard-subscriptions-status" data-testid="subscription-refresh-error">
      <span>{{ t(`subscriptionProgress.${subscriptionStore.loaded ? 'refreshError' : 'loadError'}`) }}<template v-if="subscriptionStore.lastFetchedAt !== null"> · {{ t('subscriptionProgress.updatedAt', { date: dateTime(subscriptionStore.lastFetchedAt) }) }}</template></span>
      <button type="button" class="dashboard-subscriptions-refresh" :disabled="subscriptionStore.loading" @click="refresh">{{ t('subscriptionProgress.retry') }}</button>
    </p>
    <p v-else-if="!subscriptionStore.loaded" role="status" class="dashboard-subscriptions-status">{{ t('subscriptionProgress.loading') }}</p>
    <article v-for="plan in plans" :key="plan.id" class="ag-room dashboard-subscription-plan" :data-plan-id="plan.id">
      <h3>
        <!-- How fast the account is spending now, in this plan's colour (orange from 80% used, red when spent). -->
        <SpendPulse v-if="pulse" :speed="pulse.speed" :seconds="pulse.seconds" :tone="planTone(plan.windows)" :label="t(`accountInsights.runway.pulse.${pulse.speed}`)" />
        <span>{{ plan.name || t('subscriptionProgress.planFallback', { id: plan.groupId }) }}</span>
        <i v-if="pulse" class="ag-spend-twin" aria-hidden="true" />
      </h3>
      <dl v-for="window in plan.windows" :key="window.period" class="dashboard-subscription-window" :data-period="window.period">
        <dt class="sr-only">{{ t(`subscriptionProgress.${window.oneTime ? 'oneTime' : window.period}`) }} {{ t('subscriptionProgress.remaining') }}</dt>
        <dd class="dashboard-subscription-remaining" :title="usedLine(window)"><strong>{{ window.state === 'finite' ? money(window.remaining!) : t(`subscriptionProgress.${window.state}`) }}</strong></dd>
        <dd class="dashboard-subscription-bar">
          <SubscriptionQuotaProgress v-if="window.state === 'finite'" :window="window" hide-label />
          <span v-else class="dashboard-subscription-unlimited" aria-hidden="true" />
        </dd>
      </dl>
      <p class="account-caption">{{ plan.windows.map((window) => t(`subscriptionProgress.${window.oneTime ? 'oneTime' : window.period}`)).join(' · ') }} · {{ expiryLabel(plan.expiresAt) }}</p>
    </article>
  </section>
</template>

<script setup lang="ts">
import { weeklySubscriptionAllowances } from '@/utils/subscriptionDisplay'
import SubscriptionQuotaProgress from '@/components/common/SubscriptionQuotaProgress.vue'
import SpendPulse from './core/SpendPulse.vue'
import type { PulseSpeed } from './core/runwayModel'
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSubscriptionStore } from '@/stores'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { formatSubscriptionMoney as money, getExpirationDateRelation, type SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'

const props = defineProps<{ pulse?: { speed: PulseSpeed; seconds: number | null } | null }>()
const pulse = computed(() => props.pulse ?? null)
const { t, locale } = useI18n()
/** A plan's colour is its most-used window: orange from 80%, red when spent. */
function planTone(windows: SubscriptionQuotaWindow[]): 'good' | 'warn' | 'crit' {
  const shares = windows.filter((window) => window.state === 'finite' && window.used !== null && window.limit !== null && window.limit > 0).map((window) => window.used! / window.limit!)
  const worst = Math.max(0, ...shares)
  return worst >= 1 ? 'crit' : worst >= 0.8 ? 'warn' : 'good'
}
const subscriptionStore = useSubscriptionStore()
const plans = computed(() => weeklySubscriptionAllowances(subscriptionStore.allowances))
/** Halves, thirds, then rows of two: always a division the frame's other lines share or mirror. */
const columns = computed(() => plans.value.length <= 3 ? Math.max(1, plans.value.length) : plans.value.length % 3 === 0 ? 3 : 2)
const featureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))
// A confirmed empty snapshot is not a dashboard panel; unknown/error is still useful.
const visible = computed(() => !subscriptionStore.loaded || Boolean(subscriptionStore.error) || subscriptionStore.allowances.length > 0)
function dateTime(value: number | string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return t('subscriptionProgress.unknown')
  // As the notices under the plans write it: one page, one way to say a moment.
  return date.toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
}
function expiryLabel(expiresAt: string | null) {
  if (!expiresAt) return t('subscriptionProgress.noExpiry')
  const relation = getExpirationDateRelation(expiresAt, new Date(subscriptionStore.currentTime))
  if (!relation) return t('subscriptionProgress.unknown')
  return t('subscriptionProgress.expiresAt', { date: dateTime(expiresAt) })
}
/** What the bar shows, in words, for a pointer or a screen reader. */
function usedLine(window: SubscriptionQuotaWindow) {
  const used = window.used === null ? t('subscriptionProgress.unknown') : money(window.used)
  return `${t('subscriptionProgress.used')} ${used}${window.state === 'finite' ? ` / ${money(window.limit!)}` : ''}`
}
function refresh() {
  if (featureEnabled.value) subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
}
watch(featureEnabled, (enabled) => {
  if (enabled) subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
onMounted(() => {
  if (featureEnabled.value) subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
</script>

<style scoped>
.dashboard-subscriptions-status { display: flex; flex-wrap: wrap; grid-column: 1 / -1; align-items: center; justify-content: center; gap: 0 var(--ag-space-04); box-sizing: border-box; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-05); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.dashboard-subscriptions-refresh { min-height: 24px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.dashboard-subscriptions-refresh:disabled { opacity: 0.5; cursor: wait; }
.dashboard-subscriptions-refresh:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
/* An odd plan at the end of a two-column set takes the whole row, on the axis. */
.dashboard-subscriptions[style*='--ag-rooms: 2'] > .dashboard-subscription-plan:last-of-type:nth-of-type(odd) { grid-column: 1 / -1; }
.dashboard-subscription-plan { gap: var(--ag-space-03); font-variant-numeric: tabular-nums; }
.dashboard-subscription-plan h3 { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
/* Every plan's bar is as long as its twin's: half a room, also in a room of the whole row under the twins. */
.dashboard-subscription-window { display: grid; justify-items: center; gap: var(--ag-space-03); width: min(50%, 18rem); margin: 0; }
@media (min-width: 768px) { .dashboard-subscriptions[style*='--ag-rooms: 2'] > .dashboard-subscription-plan:last-of-type:nth-of-type(odd) > .dashboard-subscription-window { width: min((100% + 2 * var(--ag-space-05) - var(--ag-gap-wall)) / 4 - var(--ag-space-05), 18rem); } }
.dashboard-subscription-window > * { margin: 0; }
.dashboard-subscription-plan > .account-caption { white-space: nowrap; }
.dashboard-subscription-bar { width: 100%; }
.dashboard-subscription-unlimited { display: block; height: 12px; border: 1px solid var(--ag-rule); background: repeating-linear-gradient(135deg, var(--ag-ink) 0 1px, transparent 1px 6px); }
</style>
