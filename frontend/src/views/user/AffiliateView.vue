<template>
  <AppLayout>
    <div class="ag-set">
      <PageLoading v-if="loading" />
      <EmptyState v-else-if="!detail" role="alert" :title="t('affiliate.loadFailed')" retry @retry="loadAffiliateDetail()" />
      <template v-else>
        <!-- The money is one picture: what is ready is the page's figure, with its one step, into the balance; under it
             what the invitations pay, whom they brought and what they paid -->
        <div class="affiliate-money">
          <div class="ag-sections">
            <div class="ag-star" data-testid="affiliate-ready">
              <p class="account-caption">{{ t('affiliate.stats.availableQuota') }}</p>
              <div class="account-hero-amount"><p class="account-hero-figure" :style="{ '--ag-digits': ready.length }">{{ ready }}</p></div>
              <p v-if="detail.aff_frozen_quota > 0" class="account-caption">{{ t('affiliate.stats.frozenQuota') }} {{ groupReading(formatCurrency(detail.aff_frozen_quota)) }}</p>
              <button class="btn btn-primary" data-span="quarter" :disabled="transferring || refreshing || detail.aff_quota <= 0" :title="detail.aff_quota <= 0 ? t('affiliate.transfer.empty') : undefined" @click="transferQuota">
                {{ transferring ? t('affiliate.transfer.transferring') : t('affiliate.transfer.button') }}
              </button>
            </div>
            <PaymentFacts :facts="figures" />
          </div>
        </div>

        <!-- The code and the link are one thing written twice: twins -->
        <div class="ag-rooms affiliate-twins" data-stack>
          <SetSection :title="t('affiliate.yourCode')" bare>
            <template #right>
              <RefreshButton :label="t('affiliate.refresh.button')" :loading="refreshing" :disabled="refreshing || transferring" @refresh="showRefreshConfirm = true" />
            </template>
            <div class="ag-room affiliate-share"><code>{{ detail.aff_code }}</code></div>
            <template #foot><button class="btn btn-secondary" :disabled="refreshing" @click="copyCode">{{ t('affiliate.copyCode') }}</button></template>
          </SetSection>
          <SetSection :title="t('affiliate.inviteLink')" bare>
            <div class="ag-room affiliate-share"><code>{{ inviteLink }}</code></div>
            <template #foot><button class="btn btn-secondary" :disabled="refreshing" @click="copyInviteLink">{{ t('affiliate.copyLink') }}</button></template>
          </SetSection>
        </div>

        <ViewTabs v-model="view" id-base="affiliate" :tabs="tabs" :label="t('affiliate.title')" />
        <!-- Everything a tab shows is one element, so it joins the tabs; on a phone each record is a frame of its own, so
             the list draws none around them -->
        <div :class="{ 'ag-frameless': cards && view === 'people' }">
          <div v-show="view === 'people'" id="affiliate-panel-people" role="tabpanel" aria-labelledby="affiliate-tab-people" data-testid="affiliate-invitee-list">
            <DataTable :columns="columns" :data="detail.invitees" row-key="user_id" :lines="rowLines" :show-mobile-field="key => key !== 'created_at'">
              <template #cell-email="{ row, mobile }">
                <div class="ag-cell-lines" :title="row.email || row.username">
                  <span class="max-w-full lg:truncate">{{ row.email || row.username || '—' }}</span>
                  <span v-if="mobile"><span class="sr-only">{{ t('affiliate.invitees.columns.joinedAt') }} </span>{{ formatDateTime(row.created_at) || '—' }}</span>
                </div>
              </template>
              <template #cell-username="{ row }"><span class="block lg:truncate" :title="row.username">{{ (row.email && row.username) || '—' }}</span></template>
              <template #cell-rebated_recharge_count="{ row }">
                <div class="ag-cell-lines">
                  <span class="tabular-nums">{{ row.rebated_recharge_count ?? 0 }} / {{ detail.rebate_recharge_limit }}</span>
                  <span v-if="row.rebated_recharge_count >= detail.rebate_recharge_limit">{{ t('affiliate.invitees.limitReached') }}</span>
                </div>
              </template>
              <template #cell-created_at="{ value }">{{ formatDateTime(value) || '—' }}</template>
              <template #cell-total_rebate="{ value }"><strong>{{ groupReading(formatCurrency(value)) }}</strong></template>
              <template #empty><EmptyState :title="t('affiliate.invitees.empty')" /></template>
            </DataTable>
          </div>
          <ul v-show="view === 'rules'" id="affiliate-panel-rules" role="tabpanel" aria-labelledby="affiliate-tab-rules" class="affiliate-rules">
            <li v-for="rule in rules" :key="rule">{{ rule }}</li>
          </ul>
        </div>
      </template>
    </div>
    <ConfirmDialog
      :show="showRefreshConfirm"
      :title="t('affiliate.refresh.title')"
      :message="t('affiliate.refresh.confirm')"
      :confirm-text="t('affiliate.refresh.button')"
      @confirm="refreshCode"
      @cancel="showRefreshConfirm = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import PageLoading from '@/components/common/PageLoading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { computed, onMounted, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import type { Column } from '@/components/common/types'
import PaymentFacts, { type PaymentFact } from '@/components/payment/PaymentFacts.vue'
import { groupReading } from '@/utils/currency'
import userAPI from '@/api/user'
import type { UserAffiliateDetail } from '@/types'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useClipboard } from '@/composables/useClipboard'
import { formatCurrency, formatDateTime } from '@/utils/format'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()

const loading = ref(true)
// DataTable draws cards below 1024px.
const cards = useMediaQuery('(max-width: 1023px)')
const transferring = ref(false)
const refreshing = ref(false)
const showRefreshConfirm = ref(false)
const detail = ref<UserAffiliateDetail | null>(null)

const inviteLink = computed(() => {
  if (!detail.value) return ''
  if (typeof window === 'undefined') return `/register?aff=${encodeURIComponent(detail.value.aff_code)}`
  return `${window.location.origin}/register?aff=${encodeURIComponent(detail.value.aff_code)}`
})

// Rebate rate is a percentage in the range [0, 100]; backend already clamps it.
// We trim trailing zeros (e.g. 20.00 → "20", 12.50 → "12.5") for a cleaner UI.
const formattedRebateRate = computed(() => {
  const v = detail.value?.effective_rebate_rate_percent ?? 0
  const rounded = Math.round(v * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString()
})

/** What can go into the balance now: the page's figure. */
const ready = computed(() => groupReading(formatCurrency(detail.value?.aff_quota ?? 0)))
const figures = computed<PaymentFact[]>(() => detail.value ? [
  // How often the rate applies belongs to the rate: "10%" alone would promise it on every top-up.
  { key: 'rate', label: `${t('affiliate.stats.rebateRate')} · ${t('affiliate.stats.rebateRateHint', { count: detail.value.rebate_recharge_limit })}`, value: `${formattedRebateRate.value}%` },
  { key: 'invited', label: t('affiliate.stats.invitedUsers'), value: detail.value.aff_count.toLocaleString() },
  { key: 'total', label: t('affiliate.stats.totalQuota'), value: groupReading(formatCurrency(detail.value.aff_history_quota)) },
] : [])

type AffiliateTab = 'people' | 'rules'
const view = ref<AffiliateTab>('people')
const tabs = computed<Array<{ value: AffiliateTab; label: string }>>(() => [
  { value: 'people', label: t('affiliate.invitees.title') },
  { value: 'rules', label: t('affiliate.tips.title') },
])
// Phone card (owner, 7 December 2026: the 560px table made a phone scroll sideways): one compact card for each invitee.
const columns = computed<Column[]>(() => [
  { key: 'email', label: t('affiliate.invitees.columns.email'), mobileRole: 'title' },
  { key: 'username', label: t('affiliate.invitees.columns.username'), mobileRole: 'pair' },
  { key: 'rebated_recharge_count', label: t('affiliate.invitees.columns.rechargeCount'), mobileRole: 'pair' },
  { key: 'created_at', label: t('affiliate.invitees.columns.joinedAt') },
  { key: 'total_rebate', label: t('affiliate.invitees.columns.rebate'), mobileRole: 'corner' },
])
/** Records of one line stand 48 high; a used-up limit writes a second line, and then they all stand 64. */
const rowLines = computed(() => detail.value?.invitees.some(row => row.rebated_recharge_count >= detail.value!.rebate_recharge_limit) ? 2 : 1)
/** The terms, one to a line; a term that is not set is not said. */
const rules = computed(() => {
  const terms = detail.value
  if (!terms) return []
  return [
    t('affiliate.tips.line2', { rate: `${formattedRebateRate.value}%`, count: terms.rebate_recharge_limit }),
    t('affiliate.tips.counting'),
    ...(terms.rebate_freeze_hours > 0 ? [t('affiliate.tips.line4', { hours: terms.rebate_freeze_hours })] : []),
    ...(terms.rebate_duration_days > 0 ? [t('affiliate.tips.duration', { days: terms.rebate_duration_days })] : []),
    ...(terms.rebate_per_invitee_cap > 0 ? [t('affiliate.tips.cap', { amount: formatCurrency(terms.rebate_per_invitee_cap) })] : []),
    t('affiliate.tips.line3'),
  ]
})

async function loadAffiliateDetail(silent = false): Promise<void> {
  if (!silent) {
    loading.value = true
  }
  try {
    detail.value = await userAPI.getAffiliateDetail()
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.loadFailed')))
  } finally {
    if (!silent) {
      loading.value = false
    }
  }
}

async function copyCode(): Promise<void> {
  if (!detail.value?.aff_code) return
  await copyToClipboard(detail.value.aff_code, t('affiliate.codeCopied'))
}

async function copyInviteLink(): Promise<void> {
  if (!inviteLink.value) return
  await copyToClipboard(inviteLink.value, t('affiliate.linkCopied'))
}

async function refreshCode(): Promise<void> {
  if (!detail.value || refreshing.value || transferring.value) return
  showRefreshConfirm.value = false
  refreshing.value = true
  try {
    const result = await userAPI.refreshAffiliateCode()
    detail.value.aff_code = result.aff_code
    appStore.showSuccess(t('affiliate.refresh.success'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.refresh.failed')))
    // A lost response can follow a committed rotation; reconcile the visible code.
    await loadAffiliateDetail(true)
  } finally {
    refreshing.value = false
  }
}

async function transferQuota(): Promise<void> {
  if (!detail.value || detail.value.aff_quota <= 0 || transferring.value || refreshing.value) return
  transferring.value = true
  try {
    const resp = await userAPI.transferAffiliateQuota()
    appStore.showSuccess(t('affiliate.transfer.success', { amount: formatCurrency(resp.transferred_quota) }))
    await Promise.all([
      loadAffiliateDetail(true),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.transferFailed')))
  } finally {
    transferring.value = false
  }
}

onMounted(() => {
  void loadAffiliateDetail()
})
</script>

<style scoped>
/* Name, value and button of the twins stand on shared rows, however long a word is. */
@media (min-width: 768px) {
  .affiliate-twins > .ag-section { grid-template-rows: subgrid; grid-row: span 3; }
}
.affiliate-share { min-height: var(--ag-space-12); }
:root body .affiliate-share > code:not(#ag) { max-width: 100%; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.affiliate-rules { margin: 0; padding: 0; list-style: none; }
.affiliate-rules > li { display: grid; place-items: center; min-height: var(--ag-row-list); padding: var(--ag-space-04) var(--ag-pad-room); text-align: center; text-wrap: balance; }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold. */
@media (min-width: 768px) { .affiliate-rules > li { word-break: keep-all; overflow-wrap: anywhere; } }
.affiliate-rules > li + li { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
</style>
