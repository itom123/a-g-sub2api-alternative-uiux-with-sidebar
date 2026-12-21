<template>
  <!-- Account notices (design: ag-system.css §20). The rules are PR 52's, unchanged (utils/serviceNotices.ts): this file
       only lays them out. One row per notice: its signal icon and title, then the facts in the notice's own words.
       A low balance or a pool near its limit is a warning, an empty wallet or pool an alert; the pools-and-fallback
       policy and a recent wallet charge are information, each under its own title, and data that did not refresh says
       so in the dashed "unknown" frame. The actions close the card: 充值 first, then the plans. -->
  <section v-if="showBalance || quotas.length || wallet || unavailable" class="card ag-notices" aria-live="polite" data-testid="service-notices">
    <div v-if="showBalance" class="ag-notice" :data-tone="balanceState === 'empty' ? 'crit' : 'warn'" data-testid="balance-warning">
      <Icon :name="balanceState === 'empty' ? 'xCircle' : 'exclamationTriangle'" size="sm" class="ag-notice-icon" aria-hidden="true" />
      <div class="ag-notice-body">
        <h3 class="ag-notice-title">{{ t(`serviceNotices.${balanceState === 'empty' ? 'emptyTitle' : 'lowTitle'}`) }}</h3>
        <p class="ag-notice-fact">{{ t('serviceNotices.available', { amount: money(profile.balance) }) }}</p>
        <p v-if="(profile.frozen_balance || 0) > 0" class="ag-notice-fact">{{ t('serviceNotices.frozen', { amount: money(profile.frozen_balance!) }) }}</p>
        <p v-if="balanceState === 'empty'" class="ag-notice-fact">{{ t('serviceNotices.emptyNote') }}</p>
        <div class="ag-notice-threshold">
          <label :for="`account-warning-threshold-${profile.id}`">{{ t('accountInsights.warning.thresholdLabel') }}</label>
          <input :id="`account-warning-threshold-${profile.id}`" v-model.number="thresholdInput" class="input" type="number" min="0" step="1" data-testid="warning-threshold" @change="saveThreshold" />
          <button type="button" class="ag-notice-link" @click="resetThreshold">{{ t('accountInsights.warning.reset') }}</button>
          <button v-if="balanceState === 'low'" type="button" class="ag-notice-link" @click="dismiss">{{ t('accountInsights.warning.dismiss') }}</button>
        </div>
        <p class="ag-notice-note">{{ t('serviceNotices.thresholdNote') }}</p>
      </div>
    </div>
    <article v-for="quota in quotas" :key="quota.id" class="ag-notice" :data-tone="quota.exhausted ? 'crit' : 'warn'" :data-testid="`quota-notice-${quota.id}`">
      <Icon :name="quota.exhausted ? 'xCircle' : 'exclamationTriangle'" size="sm" class="ag-notice-icon" aria-hidden="true" />
      <div class="ag-notice-body">
        <h3 class="ag-notice-title">{{ t(`serviceNotices.${quota.exhausted ? 'quotaEmpty' : 'quotaNear'}`, { name: quota.name || t('subscriptionProgress.planFallback', { id: quota.groupId }), percentage: quota.percentage }) }}</h3>
        <p class="ag-notice-fact">{{ t('serviceNotices.quotaRemaining', { amount: money(quota.remaining) }) }}</p>
        <p v-if="quota.resetsAt" class="ag-notice-note">{{ t('serviceNotices.resetAt', { date: dateTime(quota.resetsAt) }) }}</p>
        <p v-else class="ag-notice-note">{{ t('serviceNotices.resetUnknown') }}</p>
      </div>
    </article>
    <div v-if="quotas.length" class="ag-notice" data-tone="info" data-testid="overflow-policy">
      <Icon name="infoCircle" size="sm" class="ag-notice-icon" aria-hidden="true" />
      <div class="ag-notice-body">
        <h3 class="ag-notice-title">{{ t('serviceNotices.policyTitle') }}</h3>
        <p class="ag-notice-fact">{{ t('serviceNotices.independentPools') }}</p>
        <p class="ag-notice-fact">{{ t(`serviceNotices.overflow.${overflow}`) }}</p>
        <RouterLink to="/subscriptions" class="ag-notice-link">{{ t('serviceNotices.manageOverflow') }}</RouterLink>
      </div>
    </div>
    <div v-if="wallet" class="ag-notice" data-tone="info" data-testid="wallet-evidence">
      <Icon name="infoCircle" size="sm" class="ag-notice-icon" aria-hidden="true" />
      <div class="ag-notice-body">
        <h3 class="ag-notice-title">{{ t('serviceNotices.walletTitle') }}</h3>
        <p class="ag-notice-fact">{{ t('serviceNotices.walletCharge', { amount: money(wallet.actual_cost), date: dateTime(wallet.created_at), group: wallet.group?.name || t('serviceNotices.groupFallback', { id: wallet.group_id ?? '—' }) }) }}</p>
        <p class="ag-notice-note">{{ t('serviceNotices.walletEvidenceNote') }}</p>
        <RouterLink to="/usage" class="ag-notice-link">{{ t('serviceNotices.viewUsage') }}</RouterLink>
      </div>
    </div>
    <p v-if="unavailable" role="status" class="ag-notice-unknown" data-testid="service-notices-unavailable"><Icon name="infoCircle" size="sm" aria-hidden="true" />{{ t('serviceNotices.unavailable') }}</p>
    <div v-if="showBalance || quotas.length || wallet" class="ag-notice-actions">
      <button type="button" class="btn btn-primary" data-testid="service-top-up" @click="topUp">{{ t('accountInsights.warning.topUp') }}</button>
      <RouterLink v-if="quotas.length" to="/purchase?tab=subscription" class="btn btn-secondary">{{ t('serviceNotices.plans') }}</RouterLink>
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
import { usageAPI } from '@/api/usage'
import subscriptionsAPI from '@/api/subscriptions'
import type { SubscriptionProgressInfo, UsageLog, User } from '@/types'
import { formatSubscriptionMoney as money } from '@/utils/subscriptionQuota'
import { accountBalanceNotice, accountTopUpPath, balanceWarningThreshold, overflowNotice, quotaServiceNotices, recentWalletCharge } from '@/utils/serviceNotices'

const props = defineProps<{ profile: User }>()
const { t, locale } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()
const localOverride = ref<string | null>(null)
const dismissed = ref(false)
const thresholdInput = ref<number | null>(null)
const progress = ref<SubscriptionProgressInfo[]>([])
const walletRows = ref<UsageLog[]>([])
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
const wallet = computed(() => recentWalletCharge(walletRows.value, props.profile.id, now.value))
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
async function topUp() {
  try { if (!appStore.publicSettingsLoaded) await appStore.fetchPublicSettings() } catch { /* Redeem remains an available recovery path. */ }
  const path = accountTopUpPath(appStore.cachedPublicSettings)
  try { await router.push(path) } catch { if (path !== '/redeem') await router.push('/redeem') }
}
async function fetchWalletEvidence(signal: AbortSignal) {
  const accountId = props.profile.id
  const checkedAt = now.value
  for (let page = 1; page <= 5; page++) {
    // Use absolute row timestamps for the rolling 24h bound, not calendar-day filters
    // interpreted in a browser timezone by the shared API interceptor.
    const result = await usageAPI.query({ page, page_size: 100, billing_type: 0,
      sort_by: 'created_at', sort_order: 'desc' }, { signal })
    const rows = result.items
    const charge = recentWalletCharge(rows, accountId, checkedAt)
    if (charge) return { rows: [charge], complete: true }
    if (rows.length < 100 || rows.some(row => Date.parse(row.created_at) < checkedAt - 24 * 60 * 60_000)) return { rows: [], complete: true }
  }
  // A bounded scan cannot establish absence of spending beyond its checked pages.
  return { rows: [], complete: false }
}
async function refreshEvidence() {
  const request = ++generation
  const id = props.profile.id
  now.value = Date.now()
  controller?.abort(); controller = new AbortController()
  const signal = controller.signal
  const results = await Promise.allSettled([
    fetchWalletEvidence(signal),
    subscriptionEnabled.value ? subscriptionsAPI.getSubscriptionsProgress({ signal }) : Promise.resolve([])
  ])
  if (request !== generation || id !== props.profile.id) return
  walletRows.value = results[0].status === 'fulfilled' ? results[0].value.rows : []
  progress.value = results[1].status === 'fulfilled' ? results[1].value : []
  evidenceUnavailable.value = results.some(result => result.status === 'rejected') || results[0].status === 'fulfilled' && !results[0].value.complete
}
watch(() => props.profile.id, () => {
  walletRows.value = []; progress.value = []; evidenceUnavailable.value = false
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
