<template>
  <div
    v-if="subscriptionFeatureEnabled && visible"
    ref="containerRef"
    class="subscription-mini"
    data-testid="subscription-mini"
    @focusout="handleFocusOut"
    @pointerenter="panel.enter"
    @pointerleave="panel.leave"
  >
    <button
      ref="triggerRef"
      type="button"
      class="subscription-mini-trigger"
      :title="t('subscriptionProgress.viewDetails')"
      :aria-label="triggerLabel"
      :aria-expanded="panel.open.value"
      :aria-controls="panel.open.value ? 'header-subscription-details' : undefined"
      aria-haspopup="dialog"
      @click="panel.toggle"
    >
      <!-- A header readout (ag-system.css §4): what is left of the plan nearest its limit, over a 2px line of what is
           used. The plan's name, the other plans and the dates are one press away in the panel. -->
      <span class="subscription-mini-name">
        <template v-if="finiteWindow">{{ periodLabel(finiteWindow) }}<span class="subscription-mini-remaining">{{ ` ${t('subscriptionProgress.remaining').toLowerCase()}` }}</span></template>
        <template v-else>{{ t('subscriptionProgress.title') }}</template>
      </span>
      <span class="subscription-mini-value" data-testid="subscription-mini-remaining">
        <template v-if="selected">{{ finiteWindow ? formatCompactBalance(finiteWindow.remaining!, locale) : t(`subscriptionProgress.${selected.state === 'unlimited' ? 'unlimited' : 'unknown'}`) }}</template>
        <template v-else>{{ t(`subscriptionProgress.${subscriptionStore.error ? 'unknown' : 'loading'}`) }}</template>
      </span>
      <span v-if="selected?.limitingWindow && share(selected.limitingWindow) !== null" class="subscription-mini-line" :data-tone="tone(selected.limitingWindow)" aria-hidden="true">
        <span :style="{ width: `${share(selected.limitingWindow)}%` }" />
      </span>
    </button>

    <!-- The plans as a panel hanging from the header (owner, 6 December 2026: the layout "需要调整", with "我们已经完成
         设计的loading bar和对应颜色设计的视觉显示系统"). Each plan leads with its status signal (the tube-station forms:
         green square, amber diamond, struck red square) and its expiry; each window is a row of what is left over the
         design system's meter (fill = used: the reading purple, orange from 80%, coral once spent; unlimited is a hatched
         track), then used / limit and the share. Hover opens it, a press pins it. -->
    <div
      v-if="panel.open.value"
      id="header-subscription-details"
      class="ag-hang-panel subscription-panel"
      :style="[panel.style.value, { '--ag-hang-width': '24rem' }]"
      role="dialog"
      :aria-label="t('subscriptionProgress.title')"
      tabindex="-1"
    >
      <p v-if="subscriptionStore.error" role="status" class="subscription-note" data-tone="warn">
        [!] {{ t(`subscriptionProgress.${subscriptionStore.loaded ? 'refreshError' : 'loadError'}`) }}
        <button type="button" class="subscription-text-button" :disabled="subscriptionStore.loading" @click="refresh">{{ t('subscriptionProgress.retry') }}</button>
      </p>
      <p v-else-if="!subscriptionStore.loaded" role="status" class="subscription-note">{{ t('subscriptionProgress.loading') }}</p>
      <section v-for="plan in plans" :key="plan.id" class="subscription-plan" :data-plan-id="plan.id">
        <header class="subscription-plan-head">
          <SignalIcon v-if="planSignal(plan)" class="subscription-signal" :aspect="planSignal(plan)!" :label="t(`subscriptionProgress.${signalKey[planSignal(plan)!]}`)" />
          <h4>{{ planName(plan) }}</h4>
          <span class="subscription-expiry">{{ expiryLabel(plan.expiresAt) }}</span>
        </header>
        <div v-for="window in plan.windows" :key="window.period" class="subscription-window" :data-tone="tone(window)">
          <div class="subscription-window-head">
            <span class="subscription-window-period">{{ periodLabel(window) }}</span>
            <strong>{{ t('subscriptionProgress.remaining') }} {{ remainingLabel(window) }}</strong>
          </div>
          <div class="ag-meter" data-size="sm" :data-tone="tone(window)" :data-state="window.state">
            <div
              class="ag-meter-track"
              role="meter"
              :aria-label="`${periodLabel(window)} ${t('subscriptionProgress.used')}`"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="share(window) ?? undefined"
              :aria-valuetext="usedLine(window)"
            >
              <span v-if="share(window) !== null" class="ag-meter-fill" :style="{ width: `${share(window)}%` }" />
            </div>
          </div>
          <div class="subscription-window-foot">
            <span>{{ usedLine(window) }}</span>
            <span v-if="share(window) !== null">{{ percentLabel(window) }}</span>
          </div>
        </div>
      </section>
      <router-link to="/subscriptions" class="ag-hang-foot" @click="closeTooltip()"><Icon name="arrowRight" size="sm" aria-hidden="true" />{{ t('subscriptionProgress.viewAll') }}</router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import { useHeaderPanel } from '@/composables/useHeaderPanel'
import { useSubscriptionStore } from '@/stores'
import { weeklySubscriptionAllowances } from '@/utils/subscriptionDisplay'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { formatCompactBalance, formatSubscriptionMoney as money, getExpirationDateRelation } from '@/utils/subscriptionQuota'
import type { SubscriptionAllowance, SubscriptionQuotaWindow } from '@/utils/subscriptionQuota'

const { t, locale } = useI18n()
const subscriptionStore = useSubscriptionStore()
const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const panel = useHeaderPanel(containerRef)
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))
const plans = computed(() => weeklySubscriptionAllowances(subscriptionStore.allowances))
const selected = computed(() => plans.value[0])
const finiteWindow = computed(() => selected.value?.state === 'finite' && selected.value.limitingWindow)
// While the plans load their place is kept, but not for someone who had none last time: it came and went at every reload.
const HAD_PLANS = 'ag.header.plans'
const hadNone = (() => { try { return localStorage.getItem(HAD_PLANS) === 'none' } catch { return false } })()
const visible = computed(() => plans.value.length > 0 || (!subscriptionStore.loaded && !hadNone) || Boolean(subscriptionStore.error))
watch(() => subscriptionStore.loaded && !subscriptionStore.error ? plans.value.length > 0 : null, (has) => {
  if (has === null) return
  try { localStorage.setItem(HAD_PLANS, has ? 'some' : 'none') } catch { /* Not remembered in this browser. */ }
}, { immediate: true })
const morePlans = computed(() => plans.value.length > 1
  ? t('subscriptionProgress.morePlans', { count: plans.value.length - 1 }, plans.value.length - 1)
  : '')
const triggerLabel = computed(() => {
  const plan = selected.value
  const description = [plan ? planName(plan) : t('subscriptionProgress.title'), morePlans.value]
  if (finiteWindow.value) {
    const remaining = finiteWindow.value.remaining!
    const amount = formatCompactBalance(remaining, locale.value)
    description.push(periodLabel(finiteWindow.value), t('subscriptionProgress.remaining'), amount)
    if (amount !== money(remaining)) description.push('(' + money(remaining) + ')')
  } else if (plan) {
    description.push(t(plan.state === 'unlimited' ? 'subscriptionProgress.unlimited' : 'subscriptionProgress.unknown'))
  } else {
    description.push(t(subscriptionStore.error ? 'subscriptionProgress.unknown' : 'subscriptionProgress.loading'))
  }
  return description.filter(Boolean).join(' ') + '. ' + t('subscriptionProgress.viewDetails')
})

function planName(plan: SubscriptionAllowance) {
  return plan.name || t('subscriptionProgress.planFallback', { id: plan.groupId })
}
function periodLabel(window: SubscriptionQuotaWindow) {
  return t(`subscriptionProgress.${window.oneTime ? 'oneTime' : window.period}`)
}
function remainingLabel(window: SubscriptionQuotaWindow) {
  return window.state === 'finite' ? money(window.remaining!) : t(`subscriptionProgress.${window.state}`)
}
function limitLabel(window: SubscriptionQuotaWindow) {
  return window.state === 'finite' ? money(window.limit!) : t(`subscriptionProgress.${window.state}`)
}
/** Share of the window used, 0–100 along the meter; null when there is no finite limit to measure against. */
function share(window: SubscriptionQuotaWindow): number | null {
  if (window.state !== 'finite' || window.used === null || window.limit === null || !(window.limit > 0)) return null
  const percent = (window.used / window.limit) * 100
  return Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent * 10) / 10)) : null
}
/** The meter's colour: orange from 80% used, coral once spent, the reading purple below that. */
function tone(window: SubscriptionQuotaWindow): 'warn' | 'crit' | undefined {
  if (window.state !== 'finite') return undefined
  if (window.remaining !== null && window.remaining <= 0) return 'crit'
  const used = share(window)
  return used === null ? undefined : used >= 100 ? 'crit' : used >= 80 ? 'warn' : undefined
}
const signalKey = { go: 'signalGo', caution: 'signalCaution', stop: 'signalStop' } as const
function planSignal(plan: SubscriptionAllowance): 'go' | 'caution' | 'stop' | null {
  if (plan.state === 'unlimited') return 'go'
  if (plan.state !== 'finite') return null
  const tones = plan.windows.map(tone)
  return tones.includes('crit') ? 'stop' : tones.includes('warn') ? 'caution' : 'go'
}
function usedLine(window: SubscriptionQuotaWindow) {
  return `${t('subscriptionProgress.used')} ${window.used === null ? t('subscriptionProgress.unknown') : money(window.used)} / ${t('subscriptionProgress.limit')} ${limitLabel(window)}`
}
function percentLabel(window: SubscriptionQuotaWindow) {
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(share(window) ?? 0)}%`
}
function expiryLabel(expiresAt: string | null) {
  if (!expiresAt) return t('subscriptionProgress.noExpiry')
  const now = new Date(subscriptionStore.currentTime)
  const relation = getExpirationDateRelation(expiresAt, now)
  if (!relation) return t('subscriptionProgress.unknown')
  if (relation === 'expired') return t('subscriptionProgress.expired')
  if (relation === 'today') return t('subscriptionProgress.expiresToday')
  if (relation === 'tomorrow') return t('subscriptionProgress.expiresTomorrow')
  return t('subscriptionProgress.daysRemaining', { days: Math.ceil((Date.parse(expiresAt) - now.getTime()) / 86_400_000) })
}
function refresh() {
  if (subscriptionFeatureEnabled.value) subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
}
function closeTooltip(restoreFocus = false) {
  panel.close()
  if (restoreFocus) triggerRef.value?.focus()
}
function handleFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !containerRef.value?.contains(event.relatedTarget)) closeTooltip()
}
watch(subscriptionFeatureEnabled, (enabled) => {
  if (!enabled) closeTooltip()
  else subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
onMounted(() => {
  if (subscriptionFeatureEnabled.value) subscriptionStore.fetchActiveSubscriptions().catch(() => {})
})
</script>

<style scoped>
.subscription-mini { min-width: 0; max-width: 22rem; color: var(--ag-ink, #000) !important; }
/* No frame: a two-line readout whose type comes from the header rules (ag-system.css §4). */
.subscription-mini-trigger { position: relative; display: inline-grid; min-width: 0; max-width: 100%; align-content: center; justify-items: start; padding: 0 var(--ag-space-03); border: 0; background: transparent; text-align: left; }
.subscription-mini-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.subscription-mini-value { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.subscription-period { margin-inline-end: 0.1em; }
@media (max-width: 359px) { .subscription-period { display: none; } }
/* The limiting window's meter in the readout: a 2px line along the control's foot, clear of the figure's descenders;
   while the panel is open the ink foot takes its place and the panel shows the full meters. */
.subscription-mini-line { position: absolute; right: var(--ag-space-03); bottom: 0; left: var(--ag-space-03); height: 2px; background: color-mix(in srgb, currentColor 14%, transparent); }
.subscription-mini-line > span { display: block; height: 100%; background: var(--ag-series-1, currentColor); }
.subscription-mini-line[data-tone='warn'] > span { background: var(--ag-warn-ink, currentColor); }
.subscription-mini-line[data-tone='crit'] > span { background: var(--ag-crit, currentColor); }
.subscription-mini-trigger[aria-expanded='true'] .subscription-mini-line { display: none; }

.subscription-note { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; text-align: center; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.subscription-note[data-tone='warn'] { color: var(--ag-warn-ink, currentColor) !important; }
.subscription-plan { padding: var(--ag-space-05); }
.subscription-plan + .subscription-plan { border-top: 1px solid var(--ag-wall) !important; }
.subscription-plan-head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--ag-space-03); margin-bottom: var(--ag-space-03); }
.subscription-plan-head h4 { min-width: 0; overflow: hidden; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-overflow: ellipsis; white-space: nowrap; }
.subscription-signal { width: 16px; height: 16px; }
.subscription-expiry { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; white-space: nowrap; font-variant-numeric: tabular-nums; }
.subscription-window + .subscription-window { margin-top: var(--ag-space-05); }
.subscription-window-head, .subscription-window-foot { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-space-03); font-variant-numeric: tabular-nums; }
.subscription-window-head { margin-bottom: var(--ag-space-02); }
.subscription-window-period { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.subscription-window-head strong { font-size: var(--ag-type-body); font-weight: 600; overflow-wrap: anywhere; text-align: right; }
.subscription-window-foot { margin-top: var(--ag-space-02); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.subscription-window-foot > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.subscription-window[data-tone='crit'] .subscription-window-head strong { color: var(--ag-crit, currentColor) !important; }
.subscription-text-button { margin-inline-start: 0.5ch; text-decoration: underline; text-underline-offset: 3px; }
button:focus-visible, a:focus-visible { outline: 1px solid currentColor; outline-offset: -1px; }
@media (max-width: 639px) {
  .subscription-mini { max-width: min(40vw, 12rem); }
  .subscription-mini-trigger { padding: 0 var(--ag-space-02); }
  .subscription-mini-line { right: 0.35rem; left: 0.35rem; }
  .subscription-mini-remaining { display: none; }
}
</style>
