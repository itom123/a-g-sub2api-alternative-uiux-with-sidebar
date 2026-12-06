<template>
  <section
    v-if="featureEnabled && visible"
    class="card account-card dashboard-subscriptions"
    data-testid="dashboard-subscriptions"
    :aria-label="t('subscriptionProgress.title')"
    :aria-busy="subscriptionStore.loading"
  >
    <!-- One row per plan: name and expiry (38.2%) beside the weekly pool (61.8%), whose bar fills the width. An uncapped
         pool shows a hatched bar, so every row reads the same and no row is left blank (ag-system.css §16). -->
    <header class="account-section-head dashboard-subscriptions-heading">
      <div>
        <h2 class="account-section-title">{{ t('subscriptionProgress.title') }}</h2>
        <p class="account-section-meta dashboard-subscriptions-note">{{ t('subscriptionProgress.independentQuotas') }}</p>
      </div>
      <RefreshButton :loading="subscriptionStore.loading" :disabled="subscriptionStore.loading" :label="t('subscriptionProgress.refresh')" @refresh="refresh" />
    </header>
    <p v-if="subscriptionStore.error" role="status" class="dashboard-subscriptions-status" data-testid="subscription-refresh-error">
      {{ t(`subscriptionProgress.${subscriptionStore.loaded ? 'refreshError' : 'loadError'}`) }}
      <button type="button" class="dashboard-subscriptions-refresh" :disabled="subscriptionStore.loading" @click="refresh">{{ t('subscriptionProgress.retry') }}</button>
    </p>
    <p v-else-if="!subscriptionStore.loaded" role="status" class="dashboard-subscriptions-status">{{ t('subscriptionProgress.loading') }}</p>
    <div class="dashboard-subscription-plans">
      <article v-for="plan in plans" :key="plan.id" class="dashboard-subscription-plan" :data-plan-id="plan.id">
        <div class="dashboard-subscription-plan-heading">
          <h3>
            <!-- How fast the account is spending now, in this plan's colour (orange from 80% used, red when spent). -->
            <SpendPulse v-if="pulse" :speed="pulse.speed" :seconds="pulse.seconds" :tone="planTone(plan.windows)" :label="t(`accountInsights.runway.pulse.${pulse.speed}`)" />
            {{ plan.name || t('subscriptionProgress.planFallback', { id: plan.groupId }) }}
          </h3>
          <p>{{ expiryLabel(plan.expiresAt) }}</p>
        </div>
        <dl class="dashboard-subscription-windows">
          <div v-for="window in plan.windows" :key="window.period" class="dashboard-subscription-window" :data-period="window.period">
            <dt class="sr-only">{{ t(`subscriptionProgress.${window.oneTime ? 'oneTime' : window.period}`) }}</dt>
            <dd>
              <!-- The period reads on the head line (the term above stays for screen readers), so the bar below spans the
                   whole column and starts on the same line as the platform quota bars further down the page. -->
              <span class="dashboard-subscription-remaining">
                <span aria-hidden="true">{{ t(`subscriptionProgress.${window.oneTime ? 'oneTime' : window.period}`) }}</span>
                <span>{{ t('subscriptionProgress.remaining') }}</span>
                <strong>{{ window.state === 'finite' ? money(window.remaining!) : t(`subscriptionProgress.${window.state}`) }}</strong>
                <!-- The share used sits on this line, so the bar below runs the full width like an uncapped plan's. -->
                <span v-if="usedPercent(window)" class="dashboard-subscription-percent" aria-hidden="true">{{ usedPercent(window) }}</span>
              </span>
              <SubscriptionQuotaProgress v-if="window.state === 'finite'" :window="window" />
              <span v-else-if="window.state === 'unlimited'" class="dashboard-subscription-unlimited" aria-hidden="true" />
              <span class="dashboard-subscription-usage">
                {{ t('subscriptionProgress.used') }} {{ window.used === null ? t('subscriptionProgress.unknown') : money(window.used) }}
                / {{ t('subscriptionProgress.limit') }} {{ window.state === 'finite' ? money(window.limit!) : t(`subscriptionProgress.${window.state}`) }}
              </span>
            </dd>
          </div>
        </dl>
      </article>
    </div>
    <p v-if="subscriptionStore.lastFetchedAt !== null" class="dashboard-subscriptions-updated">
      {{ t('subscriptionProgress.updatedAt', { date: dateTime(subscriptionStore.lastFetchedAt) }) }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { weeklySubscriptionAllowances } from '@/utils/subscriptionDisplay'
import SubscriptionQuotaProgress from '@/components/common/SubscriptionQuotaProgress.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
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
const featureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))
// A confirmed empty snapshot is not a dashboard panel; unknown/error is still useful.
const visible = computed(() => !subscriptionStore.loaded || Boolean(subscriptionStore.error) || subscriptionStore.allowances.length > 0)
function dateTime(value: number | string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return t('subscriptionProgress.unknown')
  return date.toLocaleString(locale.value, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function expiryLabel(expiresAt: string | null) {
  if (!expiresAt) return t('subscriptionProgress.noExpiry')
  const relation = getExpirationDateRelation(expiresAt, new Date(subscriptionStore.currentTime))
  if (!relation) return t('subscriptionProgress.unknown')
  return t('subscriptionProgress.expiresAt', { date: dateTime(expiresAt) })
}
function refresh() {
  if (featureEnabled.value) subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
}
// Same wording and rounding as the bar's own label (SubscriptionQuotaProgress), which this card moves onto the head line.
function usedPercent(window: SubscriptionQuotaWindow) {
  const { state, used, limit } = window
  if (state !== 'finite' || used === null || limit === null || !Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return ''
  return t('subscriptionProgress.usedPercent', { percent: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(used / limit * 100) })
}
watch(featureEnabled, (enabled) => {
  if (enabled) subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
onMounted(() => {
  if (featureEnabled.value) subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
</script>

<style scoped>
.dashboard-subscriptions { color: var(--ag-ink, #000); }
.dashboard-subscriptions-heading { align-items: flex-start; }
.dashboard-subscriptions-refresh { font-size: 12px; line-height: 19px; text-decoration: underline; text-underline-offset: 3px; }
.dashboard-subscriptions-refresh:disabled { opacity: 0.5; cursor: wait; }
.dashboard-subscriptions-refresh:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.dashboard-subscriptions-status, .dashboard-subscriptions-updated { margin: 15px 0 0; font-size: 12px; line-height: 19px; }
.dashboard-subscriptions-status { padding-top: 9px; border-top: 1px solid var(--ag-rule, currentColor); }
.dashboard-subscription-plans { display: grid; }
.dashboard-subscription-plan { display: grid; gap: 12px 31px; min-width: 0; padding: 15px 0; border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.dashboard-subscription-plan:first-child { padding-top: 0; border-top: 0; }
.dashboard-subscription-plan-heading { display: grid; align-content: start; gap: 5px; min-width: 0; }
.dashboard-subscription-plan-heading h3 { display: flex; align-items: center; gap: 7px; margin: 0; font-weight: 650; overflow-wrap: anywhere; }
.dashboard-subscription-plan-heading p { margin: 0; font-size: 12px; line-height: 19px; color: color-mix(in srgb, currentColor 58%, transparent); }
.dashboard-subscription-windows { display: grid; gap: 15px; margin: 0; }
.dashboard-subscription-window { display: grid; min-width: 0; }
.dashboard-subscription-window dd { display: grid; gap: 7px; margin: 0; min-width: 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.dashboard-subscription-remaining { display: flex; align-items: baseline; flex-wrap: wrap; gap: 9px; }
.dashboard-subscription-remaining > span { font-size: 12px; line-height: 19px; color: color-mix(in srgb, currentColor 72%, transparent); }
.dashboard-subscription-remaining > .dashboard-subscription-percent { margin-left: auto; font-variant-numeric: tabular-nums; }
/* Every bar in the card runs the full width: the finite bar's own label moves to the head line above it. */
.dashboard-subscription-window :deep(.subscription-quota-progress__label) { display: none; }
.dashboard-subscription-usage { font-size: 12px; line-height: 19px; color: color-mix(in srgb, currentColor 58%, transparent); }
.dashboard-subscription-unlimited { display: block; height: 8px; border: 1px solid var(--ag-rule, currentColor); background: repeating-linear-gradient(135deg, var(--ag-ink, #000) 0 1px, transparent 1px 6px); }
@media (min-width: 768px) {
  .dashboard-subscription-plan { grid-template-columns: minmax(0, 1fr) minmax(0, 1.618fr); align-items: center; }
}
</style>
