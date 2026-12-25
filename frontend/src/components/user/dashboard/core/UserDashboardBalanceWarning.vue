<template>
  <!-- Account notices. The rules are PR 52's, unchanged (utils/serviceNotices.ts): this file only lays them out. One room a
       notice, on the axis: its signal and title, then the facts in the notice's own words. A low balance or a pool near its
       limit is a warning, an empty wallet or pool an alert; the pools-and-fallback policy is information, and data that
       did not refresh says so in a room of its own, not as a notice. One floor under them holds what can be done, 充值 at
       its end as the main act; a page that has its own 充值 leaves it out. A single wallet charge is not a notice: it is a
       fraction of a yuan, and the records have it (owner, 25 December 2026). -->
  <section v-if="showBalance || quotas.length || unavailable" class="ag-rooms account-notices" style="--ag-rooms: 1" aria-live="polite" data-testid="service-notices">
    <div v-if="showBalance" class="account-notice" :data-tone="balanceState === 'empty' ? 'crit' : 'warn'" data-testid="balance-warning">
      <h3 class="account-notice-title"><Icon :name="balanceState === 'empty' ? 'xCircle' : 'exclamationTriangle'" size="sm" class="account-notice-icon" aria-hidden="true" />{{ t(`serviceNotices.${balanceState === 'empty' ? 'emptyTitle' : 'lowTitle'}`) }}</h3>
      <p class="account-notice-fact">{{ t('serviceNotices.available', { amount: money(profile.balance) }) }}</p>
      <p v-if="(profile.frozen_balance || 0) > 0" class="account-notice-fact">{{ t('serviceNotices.frozen', { amount: money(profile.frozen_balance!) }) }}</p>
      <p v-if="balanceState === 'empty'" class="account-notice-fact">{{ t('serviceNotices.emptyNote') }}</p>
      <p class="account-notice-note">{{ t('serviceNotices.thresholdNote') }}</p>
      <div class="account-notice-threshold">
        <span class="account-notice-field">
          <label :for="`account-warning-threshold-${profile.id}`">{{ t('accountInsights.warning.thresholdLabel') }}</label>
          <input :id="`account-warning-threshold-${profile.id}`" v-model.number="thresholdInput" class="input" type="number" min="0" step="1" data-testid="warning-threshold" @change="saveThreshold" />
        </span>
        <button type="button" class="account-notice-link" @click="resetThreshold">{{ t('accountInsights.warning.reset') }}</button>
        <button v-if="balanceState === 'low'" type="button" class="account-notice-link" @click="dismiss">{{ t('accountInsights.warning.dismiss') }}</button>
      </div>
    </div>
    <article v-for="quota in quotas" :key="quota.id" class="account-notice" :data-tone="quota.exhausted ? 'crit' : 'warn'" :data-testid="`quota-notice-${quota.id}`">
      <h3 class="account-notice-title"><Icon :name="quota.exhausted ? 'xCircle' : 'exclamationTriangle'" size="sm" class="account-notice-icon" aria-hidden="true" />{{ t(`serviceNotices.${quota.exhausted ? 'quotaEmpty' : 'quotaNear'}`, { name: quota.name || t('subscriptionProgress.planFallback', { id: quota.groupId }), percentage: quota.percentage }) }}</h3>
      <p class="account-notice-fact">{{ t('serviceNotices.quotaRemaining', { amount: money(quota.remaining) }) }}</p>
      <p v-if="quota.resetsAt" class="account-notice-note">{{ t('serviceNotices.resetAt', { date: dateTime(quota.resetsAt) }) }}</p>
      <p v-else class="account-notice-note">{{ t('serviceNotices.resetUnknown') }}</p>
    </article>
    <div v-if="quotas.length" class="account-notice" data-tone="info" data-testid="overflow-policy">
      <h3 class="account-notice-title"><Icon name="infoCircle" size="sm" class="account-notice-icon" aria-hidden="true" />{{ t('serviceNotices.policyTitle') }}</h3>
      <p class="account-notice-fact">{{ t('serviceNotices.independentPools') }}</p>
      <p class="account-notice-fact">{{ t(`serviceNotices.overflow.${overflow}`) }}</p>
    </div>
    <div v-if="unavailable"><p role="status" class="account-notice-unknown" data-testid="service-notices-unavailable"><Icon name="infoCircle" size="sm" aria-hidden="true" />{{ t('serviceNotices.unavailable') }}</p></div>
    <div v-if="quotas.length || topUp && showBalance" class="ag-floor account-notice-actions">
      <RouterLink v-if="quotas.length" to="/purchase?tab=subscription" class="btn btn-secondary">{{ t('serviceNotices.plans') }}</RouterLink>
      <RouterLink v-if="quotas.length" to="/subscriptions" class="btn btn-secondary">{{ t('serviceNotices.manageOverflow') }}</RouterLink>
      <button v-if="topUp" type="button" class="btn" :class="showBalance ? 'btn-primary' : 'btn-secondary'" data-testid="service-top-up" @click="goToTopUp">{{ t('accountInsights.warning.topUp') }}</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import subscriptionsAPI from '@/api/subscriptions'
import type { SubscriptionProgressInfo, User } from '@/types'
import { formatSubscriptionMoney as money } from '@/utils/subscriptionQuota'
import { accountBalanceNotice, accountTopUpPath, balanceWarningThreshold, overflowNotice, quotaServiceNotices } from '@/utils/serviceNotices'

const props = withDefaults(defineProps<{
  profile: User
  /** Offer 充值 in the floor. Off where the page has its own. */
  topUp?: boolean
}>(), { topUp: true })
const { t, locale } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()
const localOverride = ref<string | null>(null)
const dismissed = ref(false)
const thresholdInput = ref<number | null>(null)
const progress = ref<SubscriptionProgressInfo[]>([])
const evidenceUnavailable = ref(false)
const now = ref(Date.now())
let generation = 0
let controller: AbortController | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null
const subscriptionEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))
const threshold = computed(() => balanceWarningThreshold(props.profile, appStore.cachedPublicSettings, localOverride.value))
const balanceState = computed(() => accountBalanceNotice(props.profile, threshold.value))
const showBalance = computed(() => balanceState.value === 'empty' || balanceState.value === 'low' && !dismissed.value)
const overflow = computed(() => overflowNotice(props.profile))
const quotas = computed(() => subscriptionEnabled.value && !subscriptionStore.error
  ? quotaServiceNotices(subscriptionStore.currentSubscriptions.filter(subscription => subscription.user_id === props.profile.id), progress.value, subscriptionStore.lastFetchedAt, now.value) : [])
const unavailable = computed(() => evidenceUnavailable.value || subscriptionEnabled.value && (
  Boolean(subscriptionStore.error) || subscriptionStore.lastFetchedAt !== null && now.value - subscriptionStore.lastFetchedAt > 6 * 60_000
))
function storageKey(name: string) { return `account-insights:warning-${name}:${props.profile.id}` }
function storageRead(name: string): string | null { try { return localStorage.getItem(storageKey(name)) } catch { return null } }
function storageWrite(name: string, value: string | null) { try { if (value === null) localStorage.removeItem(storageKey(name)); else localStorage.setItem(storageKey(name), value) } catch { /* Preferences remain usable for this visit. */ } }
function updateThreshold() { thresholdInput.value = threshold.value }
function saveThreshold() {
  if (typeof thresholdInput.value !== 'number' || !Number.isFinite(thresholdInput.value) || thresholdInput.value < 0) { updateThreshold(); return }
  localOverride.value = String(thresholdInput.value); storageWrite('threshold', localOverride.value)
  dismissed.value = false; storageWrite('dismissed', null)
  window.dispatchEvent(new Event('account-insights-warning-changed'))
}
function resetThreshold() { localOverride.value = null; storageWrite('threshold', null); updateThreshold(); dismissed.value = false; storageWrite('dismissed', null); window.dispatchEvent(new Event('account-insights-warning-changed')) }
function dismiss() { dismissed.value = true; storageWrite('dismissed', '1'); window.dispatchEvent(new Event('account-insights-warning-dismissed')) }
function dateTime(value: string) { return new Date(value).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' }) }
async function goToTopUp() {
  try { if (!appStore.publicSettingsLoaded) await appStore.fetchPublicSettings() } catch { /* Redeem remains an available recovery path. */ }
  const path = accountTopUpPath(appStore.cachedPublicSettings)
  try { await router.push(path) } catch { if (path !== '/redeem') await router.push('/redeem') }
}
async function refreshEvidence() {
  const request = ++generation
  const id = props.profile.id
  now.value = Date.now()
  controller?.abort(); controller = new AbortController()
  let rows: SubscriptionProgressInfo[] = []
  let failed = false
  try {
    if (subscriptionEnabled.value) rows = await subscriptionsAPI.getSubscriptionsProgress({ signal: controller.signal })
  } catch { failed = true }
  if (request !== generation || id !== props.profile.id) return
  progress.value = rows
  evidenceUnavailable.value = failed
}
watch(() => props.profile.id, () => {
  progress.value = []; evidenceUnavailable.value = false
  localOverride.value = storageRead('threshold'); dismissed.value = storageRead('dismissed') === '1'; updateThreshold()
}, { immediate: true })
watch(threshold, updateThreshold)
watch(balanceState, state => { if (!state) { dismissed.value = false; storageWrite('dismissed', null) } }, { immediate: true })
watch([() => props.profile, () => subscriptionStore.lastFetchedAt, subscriptionEnabled], () => { void refreshEvidence() }, { immediate: true })
onMounted(() => {
  if (subscriptionEnabled.value) void subscriptionStore.fetchActiveSubscriptions().catch(() => {})
  clockTimer = setInterval(() => { now.value = Date.now() }, 30000)
})
onBeforeUnmount(() => { ++generation; controller?.abort(); if (clockTimer) clearInterval(clockTimer) })
</script>

<style scoped>
/* One notice is one band on the axis, line by line in every language: its signal and title; its facts and its way on; the
   note; the threshold. */
.account-notice { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: var(--ag-space-02) var(--ag-gap-group); padding: var(--ag-space-05) var(--ag-space-06); text-align: center; text-wrap: balance; }
:root body .account-notice > :is(h3, p):not(#ag) { max-width: 100%; margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .account-notice > .account-notice-title:not(#ag) { display: flex; flex: 0 0 100%; align-items: center; justify-content: center; gap: var(--ag-gap-icon); font-weight: 600; }
.account-notice-icon { flex: none; width: 16px; height: 16px; }
:root body .account-notice[data-tone='warn'] .account-notice-icon:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .account-notice[data-tone='crit'] .account-notice-icon:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .account-notice > .account-notice-note:not(#ag) { order: 2; flex: 0 0 100%; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* The reader's own threshold: its name and field, then the two ways back to quiet, as free words. */
.account-notice-threshold { display: flex; flex: 0 0 100%; order: 3; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-gap-set) var(--ag-gap-group); margin-top: var(--ag-space-03); }
.account-notice-field { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-gap-label); }
:root body .account-notice-field > label:not(#ag) { margin: 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
:root body .account-notice-field > .input:not(#ag):not(#ag) { width: 8rem; }
:root body .account-notice-link:not(#ag) { min-height: var(--ag-control); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
:root body .account-notice-unknown:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-gap-icon); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-04) var(--ag-space-05); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.account-notice-unknown > svg { flex: none; }
:root body .account-notices > .account-notice-actions:not(#ag) { padding-block: var(--ag-space-05); }
/* Three rooms stand in pairs where a third is too short for their words. */
.account-notices { container: account-notices / inline-size; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 360px) { :root:lang(zh) body .account-notices h3:not(#ag), :root:lang(zh) body .account-notices p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
@container account-notices (min-width: 30rem) and (max-width: 59.99rem) {
  :root body .account-notices > .account-notice-actions:has(> :nth-child(3)):not(#ag):not(#ag) { display: grid; grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .account-notices > .account-notice-actions:has(> :nth-child(3)) > :last-child:nth-child(odd) { grid-column: 1 / -1; }
}
/* "Fallback settings" does not fit in half a phone: its two ways stand one over the other there. */
@container account-notices (max-width: 24rem) { :root:lang(en) body .account-notices > .account-notice-actions:not(:has(> :nth-child(3))):not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 767px) {
  .account-notice { padding: var(--ag-space-05); }
  /* A title can fill the line here, so its signal stands over it instead of beside it. */
  :root body .account-notice > .account-notice-title:not(#ag), :root body .account-notice-unknown:not(#ag) { flex-direction: column; gap: var(--ag-space-02); }
  :root body .account-notice-unknown:not(#ag) { padding-block: var(--ag-space-05); }
  .account-notice-field { flex: 1 0 100%; }
  /* On a phone a sentence is read, not a caption (owner, 10 December 2026); the note stays the second word by its ink. */
  :root body .account-notice > :is(h3, p):not(#ag):not(#ag), :root body .account-notice-unknown:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
}
</style>
