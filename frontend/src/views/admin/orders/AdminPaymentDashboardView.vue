<template>
  <AppLayout>
    <div class="ag-set" :aria-busy="loading" data-testid="payment-analytics">
      <!-- Which days, in which money: refresh and currency in the outer quarters, the three windows between them -->
      <header class="ag-rooms pay-window">
        <div><RefreshButton :loading="loading" :disabled="loading" @refresh="loadDashboard" /></div>
        <div class="ag-rooms pay-window-days" role="group" :aria-label="localT('range')">
          <button v-for="value in [7, 30, 90]" :key="value" type="button" :aria-pressed="days === value" @click="days = value">{{ localT('days', { count: value }) }}</button>
        </div>
        <div><select v-if="currencies.length > 1" v-model="currency" class="input" :aria-label="localT('currency')" data-testid="payment-currency"><option v-for="code in currencies" :key="code">{{ code }}</option></select></div>
      </header>
      <p v-if="error" role="alert" class="pay-alert">{{ localT('loadFailed') }} {{ stats ? localT('retained') : '' }} <button type="button" class="pay-retry" :disabled="loading" @click="loadDashboard">{{ localT('retry') }}</button></p>
      <PageLoading v-if="loading && !stats" />
      <template v-if="stats">
        <section class="ag-star" :aria-label="localT('title')">
          <h2 class="account-caption">{{ localT('gross') }} · {{ currency }}</h2>
          <div class="account-hero-amount">
            <p class="account-hero-figure" data-testid="payment-gross" :style="{ '--ag-digits': grossDigits.length }"><span class="sr-only">{{ currency }} </span>{{ grossDigits }}</p>
          </div>
          <p class="account-runway-figure" data-testid="payment-change"><strong>{{ change === null ? localT('noBaseline') : localT('vs', { days: loadedDays, change: `${change > 0 ? '+' : ''}${percent(change)}` }) }}</strong></p>
          <p v-if="analytics" class="account-caption" data-testid="payment-period">{{ localT('period', { start: date(analytics.period_start), end: date(analytics.period_end), timezone: analytics.timezone }) }}</p>
          <p v-else class="account-caption" role="status">{{ localT('unavailable') }}</p>
          <!-- What the figures count and when: read once, then folded -->
          <details class="account-runway-how">
            <summary>{{ t('payment.admin.figuresBasis') }}</summary>
            <ul class="pay-basis">
              <li v-for="line in basis" :key="line">{{ line }}</li>
            </ul>
          </details>
        </section>
        <PaymentFacts :facts="figures" />

        <SetSection :title="localT('trend')" bare class="pay-trend">
          <div class="ag-plot-key"><PaymentRevenueTrend :data="stats.daily_series || []" :counts="analytics?.daily_currency_counts" :currency="currency" :label="localT('trend')" :revenue-label="localT('revenue')" :orders-label="localT('orders')" :total-label="localT('rangeTotal')" :empty="localT('empty')" :locale="locale" /></div>
        </SetSection>

        <div class="ag-rooms" data-stack>
          <SetSection v-for="list in lists" :key="list.key" :title="list.title" bare>
            <div v-if="!list.rows.length" class="ag-room-state"><EmptyState shape="rows" compact :title="list.empty" /></div>
            <div v-else class="account-explorer pay-list">
              <ol class="account-explorer-rows">
                <li v-for="row in list.rows" :key="row.key" class="account-explorer-row">
                  <span class="account-explorer-name" :title="row.name"><span>{{ row.name }}</span></span>
                  <span class="account-explorer-bar" role="img" :aria-label="`${row.name}: ${percent(row.share)}`"><i :style="{ width: `${100 * (row.share ?? 0)}%` }" /></span>
                  <span class="account-explorer-share">{{ percent(row.share) }}</span>
                  <strong class="account-explorer-value">{{ row.value }}</strong>
                </li>
              </ol>
            </div>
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
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import PaymentFacts, { type PaymentFact } from '@/components/payment/PaymentFacts.vue'
import PaymentRevenueTrend from '@/features/admin-analytics/PaymentRevenueTrend.vue'
import { paymentMessages } from '@/features/admin-analytics/messages'
import { paymentMoney, paymentCurrencies, paymentRatio, paymentChange } from '@/features/admin-analytics/paymentMetrics'

const { t: localT, te, locale } = useI18n({ useScope: 'local', messages: paymentMessages })
const { t } = useI18n({ useScope: 'global' })
const days = ref(30)
const loadedDays = ref(30)
const currency = ref('CNY')
const stats = ref<DashboardStats | null>(null)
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
/* Three windows share the head's middle half, a quarter stands on either side; the chosen one is under the zone's bar,
   like a tab. On a phone the windows take the first line, the two tools the second. */
.pay-window { grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); min-height: var(--ag-band); }
.pay-window > div:not(.pay-window-days) { display: grid; place-items: center; min-height: var(--ag-band); }
.pay-window-days { --ag-rooms: 3; }
:root body .pay-window-days > button:not(#ag) { position: relative; min-height: var(--ag-band); padding: 0 8px; border: 0 !important; background: var(--ag-paper) !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; font-size: var(--ag-type-body); }
:root body .pay-window-days > button[aria-pressed='true']:not(#ag) { font-weight: 700; color: var(--ag-ink) !important; }
:root body .pay-window-days > button[aria-pressed='true']:not(#ag)::before { content: ''; position: absolute; inset: 0 0 auto; height: 4px; background: var(--ag-zone); }
:root body .pay-window-days > button:not(#ag):hover { text-decoration: underline; text-underline-offset: 5px; }
:root body .pay-window select:not(#ag):not(#ag):not(#ag) { width: 100%; height: var(--ag-band); min-height: var(--ag-band); padding: 0 40px; border: 0 !important; font-size: var(--ag-type-body); text-align: center; text-align-last: center; }
@media (max-width: 767px) {
  .pay-window { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pay-window > .pay-window-days { grid-row: 1; grid-column: 1 / -1; }
  .pay-window > div:empty { display: none; }
  .pay-window:has(> div:empty) > div { grid-column: 1 / -1; }
}
:root body .pay-alert:not(#ag) { color: var(--ag-crit-ink) !important; }
.pay-retry { margin-inline-start: 8px; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
.pay-basis { display: grid; gap: 8px; max-width: 72ch; margin: 0 auto; padding: 0; list-style: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* The key is a row of equal rooms over its plot, wall to wall. */
.pay-trend :deep(.ag-chart-key) { border-bottom: 1px solid var(--ag-rule); }
.pay-settlement { grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; height: 100%; }
.pay-trend :deep(.analytics-trend) { height: 368px; padding: calc(var(--ag-u) * 1.5); }
.pay-trend :deep(.analytics-trend:has(> .empty-state)) { height: calc(var(--ag-u) * 12); padding: var(--ag-u); }
.pay-list { display: flex; flex-direction: column; justify-content: center; height: 100%; padding: var(--ag-u) calc(var(--ag-u) * 1.5) calc(var(--ag-u) * 1.5); }
@media (max-width: 767px) { .pay-list { padding-inline: var(--ag-u); } }
</style>
