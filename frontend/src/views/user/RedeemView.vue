<template>
  <AppLayout>
    <div class="ag-set">
      <!-- One line to write the code on, one button. What it may bring waits under a word; the balance stands in the header. -->
      <form id="redeem-form" class="ag-star redeem-star" @submit.prevent="handleRedeem">
        <label for="code" class="sr-only">{{ t('redeem.redeemCodeLabel') }}</label>
        <p v-if="errorMessage" id="code-note" role="alert" class="redeem-error">{{ errorMessage }}</p>
        <p v-else id="code-note" class="account-caption">{{ t('redeem.redeemCodeHint') }}</p>
        <input
          id="code"
          v-model="redeemCode"
          type="text"
          required
          autocomplete="off"
          spellcheck="false"
          aria-describedby="code-note"
          data-span="half"
          :placeholder="t('redeem.redeemCodePlaceholder')"
          :disabled="submitting"
        />
        <details class="account-runway-how">
          <summary>{{ t('redeem.aboutCodes') }}</summary>
          <ul class="redeem-rules">
            <li>{{ t('redeem.codeRule1') }}</li>
            <li>{{ t('redeem.codeRule2') }}</li>
            <li>{{ t('redeem.codeRule3') }}<template v-if="contactInfo"> <strong>{{ contactInfo }}</strong></template></li>
            <li>{{ t('redeem.codeRule4') }}</li>
          </ul>
        </details>
      </form>
      <div class="ag-floor">
        <button type="submit" form="redeem-form" :disabled="!redeemCode || submitting" class="btn btn-primary">{{ submitting ? t('redeem.redeeming') : t('redeem.redeemButton') }}</button>
      </div>

      <!-- What the code brought -->
      <template v-if="redeemResult">
        <p role="status" class="redeem-done">{{ redeemResult.message || t('redeem.redeemSuccess') }}</p>
        <PaymentFacts :facts="resultFacts" />
      </template>

      <SetSection :title="t('redeem.recentActivity')" bare>
        <DataTable :columns="columns" :data="history" :loading="loadingHistory && history.length === 0" :show-mobile-field="key => key !== 'used_at'">
          <!-- On a phone the time stands under the name, and the subscription goes with its code -->
          <template #cell-type="{ row, mobile }">
            <div class="ag-cell-lines">
              <span>{{ getHistoryItemTitle(row) }}</span>
              <span v-if="mobile"><span class="sr-only">{{ t('redeem.activity.when') }} </span>{{ formatDateTime(row.used_at) }}</span>
              <span v-else-if="subscriptionName(row)">{{ subscriptionName(row) }}</span>
            </div>
          </template>
          <template #cell-used_at="{ value }">{{ formatDateTime(value) }}</template>
          <template #cell-code="{ row, mobile }">
            <div class="ag-cell-lines">
              <span>{{ [isAdminAdjustment(row.type) ? t('redeem.adminAdjustment') : `${row.code.slice(0, 8)}...`, mobile && subscriptionName(row)].filter(Boolean).join(' · ') }}</span>
              <span v-if="row.notes" class="redeem-note" :title="row.notes">{{ row.notes }}</span>
            </div>
          </template>
          <template #cell-value="{ row }"><strong>{{ formatHistoryValue(row) }}</strong></template>
          <!-- A list that did not load is not an empty one -->
          <template #empty>
            <EmptyState v-if="historyFailed" :title="t('redeem.historyLoadFailed')" :action-text="t('subscriptionProgress.retry')" :action-icon="false" @action="fetchHistory(1)" />
            <EmptyState v-else :title="t('redeem.historyWillAppear')" />
          </template>
        </DataTable>
      </SetSection>
      <div v-if="historyTotal > 0">
        <Pagination :page="historyPage" :total="historyTotal" :page-size="historyPageSize" @update:page="turnPage" @update:page-size="changePageSize" />
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { cnyNumber, groupReading } from '@/utils/currency'

import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { redeemAPI, authAPI, type RedeemHistoryItem } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { Column } from '@/components/common/types'
import PaymentFacts, { type PaymentFact } from '@/components/payment/PaymentFacts.vue'
import { extractApiErrorCode } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()

const REASONS = new Set(['REDEEM_CODE_NOT_FOUND', 'REDEEM_CODE_USED', 'REDEEM_CODE_EXPIRED', 'REDEEM_CODE_LOCKED', 'REDEEM_RATE_LIMITED', 'REDEEM_CODE_UNSUPPORTED_TYPE'])
const redeemCode = ref('')
const submitting = ref(false)
const redeemResult = ref<{
  message?: string
  type: string
  value: number
  new_balance?: number
  new_concurrency?: number
  group_name?: string
  group?: { name?: string }
  validity_days?: number
} | null>(null)
const errorMessage = ref('')

// History data
const history = ref<RedeemHistoryItem[]>([])
const loadingHistory = ref(false)
const historyFailed = ref(false)
const historyPage = ref(1)
const historyPageSize = ref(20)
const historyTotal = ref(0)
let historyRequest = 0
let loadedHistoryPageSize = 20
const contactInfo = ref('')

const columns = computed<Column[]>(() => [
  { key: 'type', label: t('redeem.activity.what'), mobileRole: 'title' },
  { key: 'used_at', label: t('redeem.activity.when') },
  { key: 'code', label: t('redeem.redeemCodeLabel'), mobileRole: 'lead' },
  { key: 'value', label: t('redeem.activity.change'), mobileRole: 'corner' },
])

/** What was added, and what the account has now. */
const resultFacts = computed<PaymentFact[]>(() => {
  const result = redeemResult.value
  if (!result) return []
  const facts: PaymentFact[] = []
  if (result.type === 'balance') facts.push({ key: 'added', label: t('redeem.added'), value: groupReading(`¥${cnyNumber(result.value, 2)}`) })
  else if (result.type === 'concurrency') facts.push({ key: 'added', label: t('redeem.added'), value: String(result.value), note: t('redeem.concurrentRequests') })
  else if (result.type === 'subscription') facts.push({ key: 'added', label: t('redeem.subscriptionAssigned'), value: [result.group_name || result.group?.name, result.validity_days ? t('redeem.subscriptionDays', { days: result.validity_days }) : ''].filter(Boolean).join(' · ') || '—', words: true })
  if (result.new_balance !== undefined) facts.push({ key: 'balance', label: t('redeem.newBalance'), value: groupReading(`¥${cnyNumber(result.new_balance, 2)}`) })
  if (result.new_concurrency !== undefined) facts.push({ key: 'concurrency', label: t('redeem.newConcurrency'), value: String(result.new_concurrency), note: t('redeem.requests') })
  return facts
})

// Helper functions for history display
const isBalanceType = (type: string) => {
  return type === 'balance' || type === 'admin_balance'
}

const isSubscriptionType = (type: string) => {
  return type === 'subscription'
}
const subscriptionName = (item: RedeemHistoryItem) => (isSubscriptionType(item.type) && item.group?.name) || ''

const isAdminAdjustment = (type: string) => {
  return type === 'admin_balance' || type === 'admin_concurrency'
}

const getHistoryItemTitle = (item: RedeemHistoryItem) => {
  if (item.type === 'balance') {
    return t('redeem.balanceAddedRedeem')
  } else if (item.type === 'admin_balance') {
    return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
  } else if (item.type === 'concurrency') {
    return t('redeem.concurrencyAddedRedeem')
  } else if (item.type === 'admin_concurrency') {
    return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
  } else if (item.type === 'subscription') {
    return t('redeem.subscriptionAssigned')
  }
  return t('common.unknown')
}

const formatHistoryValue = (item: RedeemHistoryItem) => {
  if (isBalanceType(item.type)) {
    return `${item.value >= 0 ? '+' : '-'}${groupReading(`¥${cnyNumber(Math.abs(item.value), 2)}`)}`
  } else if (isSubscriptionType(item.type)) {
    // 订阅类型显示有效天数；分组名称写在标题下
    return `+${item.validity_days || Math.round(item.value)}${t('redeem.days')}`
  } else {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}${item.value} ${t('redeem.requests')}`
  }
}

const fetchHistory = async (page = 1) => {
  const request = ++historyRequest
  const pageSize = historyPageSize.value
  loadingHistory.value = true
  try {
    const result = await redeemAPI.getHistory(page, pageSize)
    if (request !== historyRequest) return
    historyFailed.value = false
    history.value = result.items
    historyTotal.value = result.total
    historyPage.value = page
    historyPageSize.value = pageSize
    loadedHistoryPageSize = pageSize
  } catch (error) {
    if (request !== historyRequest) return
    historyPageSize.value = loadedHistoryPageSize
    historyFailed.value = true
    appStore.showError(t('redeem.historyLoadFailed'))
    console.error('Failed to fetch history:', error)
  } finally {
    if (request === historyRequest) loadingHistory.value = false
  }
}

/** The list turns only when it stands still, so two answers never race for one page. */
const turnPage = (page: number) => { if (!loadingHistory.value && !submitting.value) void fetchHistory(page) }
const changePageSize = (size: number) => {
  if (loadingHistory.value || submitting.value) return
  // The server answers with at most a hundred rows; a larger page would skip some.
  historyPageSize.value = Math.min(size, 100)
  void fetchHistory(1)
}

const handleRedeem = async () => {
  if (!redeemCode.value.trim()) {
    appStore.showError(t('redeem.pleaseEnterCode'))
    return
  }

  submitting.value = true
  errorMessage.value = ''
  redeemResult.value = null

  try {
    const result = await redeemAPI.redeem(redeemCode.value.trim())

    redeemResult.value = result

    // Refresh user data to get updated balance/concurrency
    try {
      await authStore.refreshUser()
    } catch (error) {
      console.error('Failed to refresh user after redeem:', error)
      appStore.showWarning(t('redeem.userRefreshFailed'))
    }

    // If subscription type, immediately refresh subscription status
    if (result.type === 'subscription') {
      try {
        await subscriptionStore.fetchActiveSubscriptions(true) // force refresh
      } catch (error) {
        console.error('Failed to refresh subscriptions after redeem:', error)
        appStore.showWarning(t('redeem.subscriptionRefreshFailed'))
      }
    }

    // Clear the input
    redeemCode.value = ''

    // Refresh history
    await fetchHistory()

    // Show success toast
    appStore.showSuccess(t('redeem.codeRedeemSuccess'))
  } catch (error: any) {
    // Why it was refused, in the reader's language; anything unknown keeps the general advice.
    const reason = extractApiErrorCode(error)
    errorMessage.value = error.response?.data?.detail || (reason && REASONS.has(reason) ? t(`redeem.errors.${reason}`) : t('redeem.failedToRedeem'))

    appStore.showError(t('redeem.redeemFailed'))
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  fetchHistory()
  try {
    const settings = await authAPI.getPublicSettings()
    contactInfo.value = settings.contact_info || ''
  } catch (error) {
    console.error('Failed to load contact info:', error)
  }
})
</script>

<style scoped>
:root body .redeem-error:not(#ag) { margin: 0; font-size: var(--ag-type-caption); font-weight: 600; line-height: 16px; color: var(--ag-crit-ink) !important; }
:root body .redeem-star > input:not(#ag) { height: calc(var(--ag-u) * 4); padding: 0; border: 0 !important; border-bottom: 1px solid var(--ag-rule) !important; outline: 0 !important; background: transparent !important; font-size: var(--ag-type-heading); font-weight: 700; line-height: calc(var(--ag-u) * 4); text-align: center; }
:root body .redeem-star > input:focus:not(#ag) { box-shadow: inset 0 -3px 0 var(--ag-ink) !important; }
:root body .redeem-star > input:not(#ag)::placeholder { font-weight: 400; opacity: 1; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
/* A long note keeps its row's height; the pointer reads the rest. A phone card shows it whole. */
@media (min-width: 1024px) { .redeem-note { max-width: 28ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
.redeem-rules { display: grid; gap: 8px; max-width: 72ch; margin: 0 auto; padding: 0; list-style: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
:root body .redeem-done:not(#ag) { font-weight: 700; }
@media (max-width: 767px) { :root body .redeem-star > input:not(#ag) { font-size: var(--ag-type-title); } }
</style>
