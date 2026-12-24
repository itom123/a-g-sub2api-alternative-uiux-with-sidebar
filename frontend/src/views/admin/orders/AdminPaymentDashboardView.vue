<template>
  <AppLayout>
    <div class="ag-set" :aria-busy="loading" data-testid="payment-analytics">
      <!-- Which days, in which money: the three windows on the axis, the currency at the left wall when there is a choice, and
           refresh with its time at the right wall, where the lists beside this page have it -->
      <header class="ag-title-card pay-window">
        <div class="ag-title-side"><select v-if="currencies.length > 1" v-model="currency" class="input" :aria-label="localT('currency')" data-testid="payment-currency"><option v-for="code in currencies" :key="code">{{ code }}</option></select></div>
        <div class="pay-window-days">
          <div class="ag-segmented" role="group" :aria-label="localT('range')">
            <button v-for="value in [7, 30, 90]" :key="value" type="button" :aria-pressed="days === value" @click="days = value">{{ localT('days', { count: value }) }}</button>
          </div>
        </div>
        <div class="ag-title-side">
          <RefreshStamp :loading="loading" :disabled="loading" @refresh="loadDashboard">
            <time :datetime="loadedAt?.toISOString()" :title="formatDateTime(loadedAt)">{{ formatTime(loadedAt) || '—' }}</time>
          </RefreshStamp>
        </div>
      </header>
      <PaymentAlert v-if="error && stats" retry :busy="loading" @retry="loadDashboard">{{ localT('retained') }}</PaymentAlert>
      <PageLoading v-if="loading && !stats" />
      <EmptyState v-else-if="error && !stats" role="alert" :title="localT('loadFailed')" retry @retry="loadDashboard" />
      <template v-if="stats">
        <!-- One picture of the period: what came in, and under it how it came -->
        <div class="pay-summary">
          <div class="ag-sections">
            <section class="ag-star" :aria-label="localT('title')">
              <h2 class="account-caption">{{ localT('gross') }} · {{ currency }}</h2>
              <div class="account-hero-amount">
                <p class="account-hero-figure" data-testid="payment-gross" :style="{ '--ag-digits': grossDigits.length }"><span class="sr-only">{{ currency }} </span>{{ grossDigits }}</p>
              </div>
              <p class="account-runway-figure" data-testid="payment-change"><strong>{{ change === null ? localT('noBaseline') : localT('vs', { days: loadedDays, change: `${change > 0 ? '+' : ''}${percent(change)}` }) }}</strong></p>
              <p v-if="analytics" class="account-caption" data-testid="payment-period">{{ localT('period', { start: date(analytics.period_start), end: date(analytics.period_end), timezone: analytics.timezone }) }}</p>
              <p v-else class="pay-missing" role="status">{{ localT('unavailable') }}</p>
              <!-- What the figures count and when: read once, then folded -->
              <details class="account-runway-how">
                <summary>{{ t('payment.admin.figuresBasis') }}</summary>
                <ul class="pay-basis">
                  <li v-for="line in basis" :key="line">{{ line }}</li>
                </ul>
              </details>
            </section>
            <PaymentFacts :facts="figures" />
          </div>
        </div>

        <SetSection :title="localT('trend')" bare class="pay-trend">
          <div class="ag-plot-key"><PaymentRevenueTrend :data="stats.daily_series || []" :counts="analytics?.daily_currency_counts" :currency="currency" :label="localT('trend')" :revenue-label="localT('revenue')" :orders-label="localT('orders')" :total-label="localT('rangeTotal')" :empty="localT('empty')" :locale="locale" /></div>
        </SetSection>

        <div class="ag-rooms" data-stack>
          <SetSection v-for="list in lists" :key="list.key" :title="list.title" bare>
            <div v-if="!list.rows.length" class="ag-room-state"><EmptyState shape="rows" compact :title="list.empty" /></div>
            <ol v-else class="account-explorer-rows pay-list">
              <li v-for="row in list.rows" :key="row.key" class="account-explorer-row">
                <span class="account-explorer-name" :title="row.name"><span><BreakingText :text="row.name" /></span></span>
                <span class="account-explorer-bar" role="img" :aria-label="`${row.name}: ${percent(row.share)}`"><i :style="{ width: `${100 * (row.share ?? 0)}%` }" /></span>
                <span class="account-explorer-share">{{ percent(row.share) }}</span>
                <strong class="account-explorer-value">{{ row.value }}</strong>
              </li>
            </ol>
          </SetSection>
          <SetSection v-if="analytics" :title="localT('settlement')" bare>
            <dl class="ag-rooms ag-figures pay-settlement">
              <div v-for="line in settlement" :key="line.key"><dt>{{ line.label }}</dt><dd :data-testid="line.testid">{{ line.value }}</dd></div>
            </dl>
          </SetSection>
        </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { DashboardStats } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshStamp from '@/components/admin/dashboard/RefreshStamp.vue'
import SetSection from '@/components/common/SetSection.vue'
import PaymentAlert from '@/components/payment/PaymentAlert.vue'
import PaymentFacts, { type PaymentFact } from '@/components/payment/PaymentFacts.vue'
import PaymentRevenueTrend from '@/features/admin-analytics/PaymentRevenueTrend.vue'
import { formatDateTime, formatTime } from '@/utils/format'
import { paymentMessages } from '@/features/admin-analytics/messages'
import { paymentMoney, paymentCurrencies, paymentRatio, paymentChange } from '@/features/admin-analytics/paymentMetrics'

const { t: localT, te, locale } = useI18n({ useScope: 'local', messages: paymentMessages })
const { t } = useI18n({ useScope: 'global' })
const days = ref(30)
const loadedDays = ref(30)
const currency = ref('CNY')
const stats = ref<DashboardStats | null>(null)
/** When the figures on the page were read. */
const loadedAt = ref<Date | null>(null)
const loading = ref(false)
const error = ref(false)
let requestVersion = 0
const analytics = computed(() => stats.value?.analytics)
const currencies = computed(() => paymentCurrencies(stats.value))
const gross = computed(() => stats.value?.total_amount[currency.value] || 0)
const change = computed(() => paymentChange(gross.value, analytics.value?.previous_amount[currency.value] || 0))
const conversion = computed(() => analytics.value ? paymentRatio(analytics.value.converted_orders, analytics.value.created_orders) : null)
const topUsers = computed(() => stats.value?.top_users?.[currency.value] || [])
const products = computed(() => (analytics.value?.products || []).filter(item => (item.amount[currency.value] || 0) > 0))
function money(value: number) { return paymentMoney(value, currency.value, locale.value) }
/** The figure at the top without its currency, which stands in the line above it. */
const grossDigits = computed(() => money(gross.value).replace(currency.value, '').trim())
function percent(value: number | null) { return value === null ? '—' : new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 1 }).format(value) }
function date(value: string) { return value.slice(0, 10) }
function productLabel(value: string) { return ['balance', 'subscription'].includes(value) ? localT(value) : localT('other') }
function statusLabel(value: string) { const key = value.toLowerCase(); return te(key) ? localT(key) : value }
const figures = computed<PaymentFact[]>(() => {
  const now = analytics.value
  const average = stats.value?.avg_amount[currency.value]
  return [
    { key: 'conversion', testid: 'payment-conversion', label: localT('conversion'), value: percent(conversion.value), note: now ? localT('conversionHint', { paid: now.converted_orders, total: now.created_orders }) : undefined },
    { key: 'payers', label: localT('payers'), value: now ? String(now.paying_users) : '—', note: now ? localT('repeatHint', { count: now.repeat_paying_users, rate: percent(paymentRatio(now.repeat_paying_users, now.paying_users)) }) : undefined },
    { key: 'average', label: localT('average'), value: average == null ? '—' : money(average) },
  ]
})
/** Lists of one kind: each row a name, its share of the whole and its figure. An older server knows the customers only. */
const lists = computed(() => [
  ...(analytics.value ? [{ key: 'products', title: localT('products'), empty: localT('noPaid'), rows: products.value.map(item => ({ key: item.order_type, name: productLabel(item.order_type), share: paymentRatio(item.amount[currency.value] || 0, gross.value), value: money(item.amount[currency.value] || 0) })) },
  { key: 'status', title: localT('orderHealth'), empty: localT('noData'), rows: analytics.value.status_counts.map(item => ({ key: item.status, name: statusLabel(item.status), share: paymentRatio(item.count, analytics.value!.created_orders), value: String(item.count) })) }] : []),
  { key: 'users', title: localT('topUsers'), empty: localT('noPaid'), rows: topUsers.value.map(user => ({ key: String(user.user_id), name: user.email || `#${user.user_id}`, share: paymentRatio(user.amount, gross.value), value: money(user.amount) })) },
])
/** What came back, and what is left of the figure at the top. */
const settlement = computed(() => analytics.value ? [
  { key: 'refunds', label: localT('refunds'), value: money(analytics.value.cohort_refund_amount[currency.value] || 0) },
  { key: 'net', testid: 'payment-net', label: localT('net'), value: money(analytics.value.cohort_net_amount[currency.value] || 0) },
] : [])
const basis = computed(() => [localT('scope'), localT('trendHint'), localT('previousHint'), localT('orderHealthHint'), localT('refundsHint')])
async function loadDashboard() {
  const version = ++requestVersion
  const requestedDays = days.value
  loading.value = true
  error.value = false
  try {
    const response = await adminPaymentAPI.getDashboard(requestedDays)
    if (version !== requestVersion) return
    stats.value = response.data
    loadedDays.value = requestedDays
    loadedAt.value = new Date()
    if (!currencies.value.includes(currency.value)) currency.value = currencies.value[0] || 'CNY'
  } catch {
    if (version === requestVersion) error.value = true
  } finally {
    if (version === requestVersion) loading.value = false
  }
}
watch(days, loadDashboard)
onMounted(loadDashboard)
onUnmounted(() => { requestVersion++ })
</script>

<style scoped>
/* The three windows on the axis, between currency and refresh; on a phone they take the first line. */
.pay-window-days { display: flex; justify-content: center; min-width: 0; }
.pay-window select { width: 100%; }
@media (max-width: 767px) {
  .pay-window > .pay-window-days { grid-row: 1; grid-column: 1 / -1; }
  .pay-window-days > .ag-segmented { width: 100%; }
}
/* Why figures are missing is a sentence, not the caption of a figure. */
:root body .pay-missing:not(#ag) { max-width: min(60ch, calc(100% - 4 * var(--ag-space-05))); margin: 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-wrap: balance; }
.pay-basis { display: grid; gap: var(--ag-space-03); max-width: 72ch; margin: 0 auto; padding: 0; list-style: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; overflow-wrap: anywhere; }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold, and a sentence has the reading size. */
@media (min-width: 768px) { .pay-basis { word-break: keep-all; } }
@media (max-width: 767px) { .pay-basis { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* The key is a row of equal rooms over its plot, wall to wall. */
.pay-trend :deep(.ag-chart-key) { border-bottom: 1px solid var(--ag-wall) !important; }
.pay-settlement { grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; height: 100%; }
.pay-trend :deep(.analytics-trend) { height: 368px; padding: var(--ag-pad-room); }
.pay-trend :deep(.analytics-trend:has(> .empty-state)) { height: calc(var(--ag-space-05) * 12); }
/* A ranked list as on the account page: its rows run from wall to wall and share the height of the room beside them, the
   shares stand on one line, and so do the figures. */
.pay-list { grid-template-columns: minmax(0, 1fr) auto auto; grid-auto-rows: minmax(var(--ag-row-list), 1fr); column-gap: var(--ag-space-05); height: 100%; border-top: var(--ag-line) solid var(--ag-wall) !important; }
.pay-list > .account-explorer-row { grid-column: 1 / -1; grid-template-columns: subgrid; grid-template-areas: 'name share value' 'bar bar bar'; align-content: center; padding: var(--ag-space-02) var(--ag-pad-room) var(--ag-space-03); }
.pay-list .account-explorer-name { grid-area: name; }
.pay-list .account-explorer-bar { grid-area: bar; }
.pay-list .account-explorer-share { grid-area: share; }
.pay-list .account-explorer-value { grid-area: value; }
/* On a phone there is no pointer to read the rest of an address: it takes a second line, after one of its marks. */
@media (min-width: 768px) { .pay-list :deep(wbr) { display: none; } }
@media (max-width: 767px) { .pay-list .account-explorer-name > span { white-space: normal; overflow-wrap: anywhere; } }
</style>
