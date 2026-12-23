<template>
  <AppLayout>
    <div class="analytics-page" style="--analytics-accent: var(--ag-zone-money)" :aria-busy="loading" data-testid="payment-analytics">
      <header class="analytics-toolbar">
        <div><h1 class="page-title">{{ localT('title') }}</h1><p class="analytics-caption">{{ localT('description') }}</p></div>
        <div class="analytics-actions">
          <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="localT('range')">
            <button v-for="value in [7, 30, 90]" :key="value" type="button" :aria-pressed="days === value" @click="days = value">{{ localT('days', { count: value }) }}</button>
          </div>
          <label v-if="currencies.length > 1" class="analytics-filter"><span class="analytics-caption">{{ localT('currency') }}</span><select v-model="currency" class="input" data-testid="payment-currency"><option v-for="code in currencies" :key="code">{{ code }}</option></select></label>
          <RefreshButton :loading="loading" :disabled="loading" @refresh="loadDashboard" />
          <RouterLink to="/admin/orders" class="btn btn-secondary">{{ localT('ordersLink') }}</RouterLink>
        </div>
      </header>
      <div v-if="error" class="analytics-error" role="alert"><span>{{ localT('loadFailed') }} {{ stats ? localT('retained') : '' }}</span><button type="button" class="btn btn-secondary" :disabled="loading" @click="loadDashboard">{{ localT('retry') }}</button></div>
      <PageLoading v-if="loading && !stats" />
      <template v-if="stats">
        <p v-if="analytics" class="analytics-caption" data-testid="payment-period">{{ localT('period', { start: date(analytics.period_start), end: date(analytics.period_end), timezone: analytics.timezone }) }}</p>
        <p v-else class="analytics-caption" role="status">{{ localT('unavailable') }}</p>
        <section class="analytics-kpis" :aria-label="localT('title')">
          <article class="analytics-kpi">
            <h2 class="analytics-label">{{ localT('gross') }} <small>{{ currency }}</small></h2>
            <StatFigure class="analytics-value" data-testid="payment-gross" :value="money(gross)" />
            <p class="analytics-caption">{{ analytics ? localT('paidOrders', { count: analytics.currency_order_counts[currency] || 0 }) : localT('noData') }}</p>
            <p class="analytics-caption" data-testid="payment-change">{{ change === null ? localT('noBaseline') : localT('vs', { days: loadedDays, change: `${change > 0 ? '+' : ''}${percent(change)}` }) }}</p>
          </article>
          <article class="analytics-kpi"><h2 class="analytics-label">{{ localT('conversion') }}</h2><StatFigure class="analytics-value" data-testid="payment-conversion" :value="percent(conversion)" /><p class="analytics-caption">{{ analytics ? localT('conversionHint', { paid: analytics.converted_orders, total: analytics.created_orders }) : '—' }}</p></article>
          <article class="analytics-kpi"><h2 class="analytics-label">{{ localT('payers') }}</h2><StatFigure class="analytics-value" :value="analytics?.paying_users ?? '—'" /><p class="analytics-caption">{{ analytics ? localT('repeatHint', { count: analytics.repeat_paying_users, rate: percent(paymentRatio(analytics.repeat_paying_users, analytics.paying_users)) }) : '—' }}</p></article>
          <article class="analytics-kpi"><h2 class="analytics-label">{{ localT('average') }}</h2><StatFigure class="analytics-value" :value="stats.avg_amount[currency] == null ? '—' : money(stats.avg_amount[currency])" /><p class="analytics-caption">{{ localT('averageHint') }}</p></article>
        </section>
        <div class="analytics-columns">
          <div class="analytics-stack">
            <section class="analytics-panel">
              <div class="analytics-panel-head"><div><h2>{{ localT('trend') }}</h2><p class="analytics-caption">{{ localT('trendHint') }}</p></div><span class="analytics-caption">{{ currency }}</span></div>
              <PaymentRevenueTrend :data="stats.daily_series || []" :counts="analytics?.daily_currency_counts" :currency="currency" :label="localT('trend')" :revenue-label="localT('revenue')" :orders-label="localT('orders')" :total-label="localT('rangeTotal')" :empty="localT('empty')" :locale="locale" />
              <p class="analytics-caption">{{ localT('previousHint') }}</p>
            </section>
            <section class="analytics-panel">
              <div class="analytics-panel-head"><div><h2>{{ localT('products') }}</h2><p class="analytics-caption">{{ localT('productsHint') }}</p></div></div>
              <ul v-if="products.length" class="analytics-list"><li v-for="product in products" :key="product.order_type"><div class="analytics-row"><strong>{{ productLabel(product.order_type) }}</strong><span>{{ money(product.amount[currency] || 0) }} · {{ percent(paymentRatio(product.amount[currency] || 0, gross)) }}</span></div><div class="analytics-meter" aria-hidden="true"><span :style="{ width: `${100 * (paymentRatio(product.amount[currency] || 0, gross) ?? 0)}%` }" /></div></li></ul>
              <p v-else class="analytics-caption analytics-empty">{{ localT('noPaid') }}</p>
            </section>
            <section v-if="analytics" class="analytics-panel">
              <div class="analytics-panel-head"><h2>{{ localT('settlement') }}</h2></div>
              <dl class="analytics-ledger"><div><dt>{{ localT('gross') }}</dt><dd>{{ money(gross) }}</dd></div><div><dt>{{ localT('refunds') }}</dt><dd>{{ money(analytics.cohort_refund_amount[currency] || 0) }}</dd></div><div><dt>{{ localT('net') }}</dt><dd data-testid="payment-net">{{ money(analytics.cohort_net_amount[currency] || 0) }}</dd></div></dl>
              <p class="analytics-caption" style="margin-top: var(--ag-g-15)">{{ localT('refundsHint') }}</p>
            </section>
          </div>
          <div class="analytics-stack">
            <section class="analytics-panel">
              <div class="analytics-panel-head"><div><h2>{{ localT('orderHealth') }}</h2><p class="analytics-caption">{{ localT('orderHealthHint') }}</p></div></div>
              <ul v-if="analytics?.status_counts.length" class="analytics-list"><li v-for="status in analytics.status_counts" :key="status.status"><div class="analytics-row"><span>{{ statusLabel(status.status) }}</span><strong>{{ status.count }}</strong></div><div class="analytics-meter" aria-hidden="true"><span :style="{ width: `${100 * (paymentRatio(status.count, analytics.created_orders) || 0)}%` }" /></div></li></ul>
              <p v-else class="analytics-caption analytics-empty">{{ localT('noData') }}</p>
            </section>
            <section class="analytics-panel">
              <div class="analytics-panel-head"><div><h2>{{ localT('topUsers') }}</h2><p class="analytics-caption">{{ localT('topUsersHint') }}</p></div></div>
              <ol v-if="topUsers.length" class="analytics-list"><li v-for="(user, index) in topUsers" :key="user.user_id"><div class="analytics-row"><span class="analytics-rank"><small>{{ String(index + 1).padStart(2, '0') }}</small><span>{{ user.email || `#${user.user_id}` }}</span></span><strong>{{ money(user.amount) }}</strong></div><p class="analytics-caption">{{ localT('share', { percent: percent(paymentRatio(user.amount, gross)) }) }}</p><div class="analytics-meter" aria-hidden="true"><span :style="{ width: `${100 * (paymentRatio(user.amount, gross) || 0)}%` }" /></div></li></ol>
              <p v-else class="analytics-caption analytics-empty">{{ localT('noPaid') }}</p>
            </section>
          </div>
        </div>
        <p class="analytics-caption">{{ localT('scope') }}</p>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import StatFigure from '@/components/common/StatFigure.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { DashboardStats } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import PaymentRevenueTrend from '@/features/admin-analytics/PaymentRevenueTrend.vue'
import { paymentMessages } from '@/features/admin-analytics/messages'
import { paymentMoney, paymentCurrencies, paymentRatio, paymentChange } from '@/features/admin-analytics/paymentMetrics'

const { t: localT, te, locale } = useI18n({ useScope: 'local', messages: paymentMessages })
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
function percent(value: number | null) { return value === null ? '—' : new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 1 }).format(value) }
function date(value: string) { return value.slice(0, 10) }
function productLabel(value: string) { return ['balance', 'subscription'].includes(value) ? localT(value) : localT('other') }
function statusLabel(value: string) { const key = value.toLowerCase(); return te(key) ? localT(key) : value }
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

<style scoped src="@/features/admin-analytics/analytics.css"></style>
