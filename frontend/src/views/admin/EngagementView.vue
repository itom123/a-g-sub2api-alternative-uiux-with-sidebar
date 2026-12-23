<template>
  <AppLayout>
    <div class="ag-page ag-engagement">
      <header class="ag-engagement-head">
        <div>
          <p class="ag-engagement-lede">{{ t('engagement.lede') }}</p>
          <p v-if="overview" class="ag-engagement-meta">
            <span>{{ t('engagement.overview.coverage', { count: overview.customers.length }) }}</span>
            <span>{{ t('engagement.overview.autoUpdate') }}</span>
          </p>
        </div>
        <div class="ag-engagement-actions">
          <span v-if="overview" class="ag-engagement-updated">{{ t('engagement.computedAt', { time: clock(overview.computed_at) }) }}</span>
          <RefreshButton :loading="loading || refitting" @refresh="reload" />
        </div>
      </header>
      <div v-if="error" class="ag-engagement-error" role="alert">
        <Icon name="exclamationTriangle" size="sm" /><span>{{ error }}</span>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || refitting" @click="reload">{{ t('engagement.retry') }}</button>
      </div>
      <PageLoading v-if="loading && !overview" />
      <template v-if="overview">
        <DashboardStatGrid>
          <div v-for="card in cards" :key="card.key" class="card ag-engagement-stat" :data-testid="`engagement-stat-${card.key}`">
            <p class="ag-pay-stat-label"><span>{{ card.label }}</span></p>
            <StatFigure class="ag-engagement-stat-figure" :value="card.figure" />
            <p class="ag-engagement-stat-caption">{{ card.caption }}</p>
          </div>
        </DashboardStatGrid>
        <EngagementOverviewCharts :overview="overview" />
      </template>

      <section v-if="overview" class="card ag-engagement-table" aria-labelledby="engagement-customers-title">
        <header class="ag-engagement-table-head">
          <div>
            <h2 id="engagement-customers-title" class="ag-chart-title">{{ t('engagement.overview.customers') }}</h2>
            <p class="ag-chart-hint">{{ t('engagement.overview.customersHint') }}</p>
          </div>
          <span class="ag-engagement-muted" role="status">{{ t('engagement.overview.showing', { shown: rows.length, total: customers.length }) }}</span>
        </header>
        <div class="ag-engagement-filters">
          <div class="ag-segmented" role="group" :aria-label="t('engagement.filters.label')">
            <button v-for="option in filterOptions" :key="option" type="button" :aria-pressed="filter === option"
              :data-testid="`engagement-filter-${option}`" @click="filter = option">
              {{ t(`engagement.filters.${option}`) }}<span class="ag-engagement-count">{{ counts[option] }}</span>
            </button>
          </div>
          <label class="ag-engagement-search">
            <span class="sr-only">{{ t('engagement.searchPlaceholder') }}</span>
            <input v-model="search" type="search" class="input" maxlength="200"
              :title="t('engagement.searchPlaceholder')" :placeholder="t('engagement.searchFields')" />
          </label>
        </div>
        <DataTable :columns="columns" :data="rows" row-key="user_id" default-sort-key="p7"
          default-sort-order="desc" sort-storage-key="ag-engagement-sort" clickable-rows @row-click="open">
          <template #cell-email="{ row }">
            <div class="ag-engagement-customer">
              <button type="button" class="ag-engagement-identity" :aria-label="t('engagement.overview.openCustomer', { email: row.email })" @click.stop="open(row)">
                <strong>{{ row.email }}</strong><Icon name="chevronRight" size="sm" />
              </button>
              <span v-if="row.username" class="ag-engagement-muted">{{ row.username }}</span>
              <ul v-if="row.drivers?.length" class="ag-engagement-drivers" data-testid="engagement-driver">
                <li :data-effect="row.drivers[0].effect > 0 ? 'up' : 'down'">{{ driverText(t, row.drivers[0]) }}</li>
              </ul>
            </div>
          </template>
          <template #cell-level="{ row }">
            <div class="ag-engagement-stack">
              <span class="ag-engagement-state"><SignalIcon :aspect="conditionSignal(row.condition)" :label="t(`engagement.conditions.${row.condition}`)" aria-hidden="true" />{{ t(`engagement.conditions.${row.condition}`) }}</span>
              <span class="ag-engagement-muted">{{ t('engagement.level', { level: row.level }) }}</span>
            </div>
          </template>
          <template #cell-daily="{ row }"><span>{{ formatCny(row.expected_daily_spend) }}</span></template>
          <template #cell-runway="{ row }">
            <div class="ag-engagement-stack"><span>{{ formatCny(row.balance) }}</span><span class="ag-engagement-muted">{{ runwayText(t, row.runway_days) }}</span></div>
          </template>
          <template #cell-p7="{ row }">
            <div class="ag-engagement-chance">
              <strong :data-testid="`engagement-p7-${row.user_id}`">{{ percent(row.forecast.p_topup_7d) }}</strong>
              <div class="ag-usage-meter" :data-tone="row.forecast.p_topup_7d >= 0.5 ? 'good' : undefined" role="progressbar"
                :aria-label="t('engagement.columns.p7')" :aria-valuenow="Math.round(row.forecast.p_topup_7d * 100)" aria-valuemin="0" aria-valuemax="100">
                <span :style="{ width: `${Math.round(row.forecast.p_topup_7d * 100)}%` }" />
              </div>
            </div>
          </template>
          <template #cell-next="{ row }">
            <div class="ag-engagement-stack">
              <span>{{ nextTopupText(t, row.forecast.next_topup_days) }}</span>
              <span class="ag-engagement-muted">{{ t('engagement.nextDetail', { amount: formatCny(row.typical_topup), last: row.last_topup_at ? formatRelativeTime(row.last_topup_at) : t('engagement.never') }) }}</span>
            </div>
          </template>
          <template #empty><EmptyState compact :title="customers.length ? t('engagement.noMatch') : t('engagement.empty')" /></template>
        </DataTable>
      </section>
      <EngagementModelCard v-if="overview" data-testid="engagement-model" :overview="overview" :busy="loading || refitting" :refitting="refitting" @refit="refit" />
      <EngagementCustomerDialog :user-id="selected" @close="selected = null" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatFigure from '@/components/common/StatFigure.vue'
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import type { Column } from '@/components/common/types'
import EngagementCustomerDialog from '@/components/admin/engagement/EngagementCustomerDialog.vue'
import EngagementOverviewCharts from '@/components/admin/engagement/EngagementOverviewCharts.vue'
import EngagementModelCard from '@/components/admin/engagement/EngagementModelCard.vue'
import { conditionSignal, driverText, matchesFilter, matchesSearch, nextTopupText, percent, runwayText, type EngagementFilter } from '@/components/admin/engagement/engagement'
import { engagementAPI, type EngagementCustomer, type EngagementOverview } from '@/api/admin/engagement'
import { formatCny } from '@/utils/currency'
import { formatRelativeTime } from '@/utils/format'

const { t, locale } = useI18n()
const overview = ref<EngagementOverview | null>(null)
const loading = ref(false)
const refitting = ref(false)
const error = ref('')
const filter = ref<EngagementFilter>('all')
const search = ref('')
const selected = ref<number | null>(null)
const filterOptions: EngagementFilter[] = ['all', 'likely', 'deplete', 'risk']
let controller: AbortController | undefined
let timer: ReturnType<typeof setInterval> | undefined
let disposed = false

function failed(e: unknown) {
  const status = (e as { status?: number; response?: { status?: number } })?.status ?? (e as { response?: { status?: number } })?.response?.status
  error.value = status === 503 ? t('engagement.disabled') : t('engagement.loadFailed')
}

async function reload() {
  if (refitting.value) return
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  try {
    const data = await engagementAPI.getOverview(request.signal)
    if (request.signal.aborted) return
    overview.value = data
    error.value = ''
  } catch (e) {
    if (!request.signal.aborted) failed(e)
  } finally {
    if (controller === request) loading.value = false
  }
}

async function refit() {
  if (loading.value || refitting.value) return
  refitting.value = true
  try {
    const data = await engagementAPI.refresh(true)
    if (disposed) return
    overview.value = data
    error.value = ''
  } catch (e) {
    if (!disposed) failed(e)
  } finally {
    refitting.value = false
  }
}

function open(row: EngagementCustomer) { selected.value = row.user_id }
function clock(at: string): string { return new Date(at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }) }
const customers = computed(() => overview.value?.customers ?? [])
const counts = computed(() => Object.fromEntries(filterOptions.map((option) => [option, customers.value.filter((c) => matchesFilter(c, option)).length])) as Record<EngagementFilter, number>)
const rows = computed(() => customers.value.filter((c) => matchesFilter(c, filter.value) && matchesSearch(c, search.value))
  .map((c) => ({ ...c, p7: c.forecast.p_topup_7d, next: c.forecast.next_topup_days ?? Infinity, daily: c.expected_daily_spend, runway: c.runway_days ?? Infinity })))
const columns = computed<Column[]>(() => [
  { key: 'email', label: t('engagement.columns.customer'), sortable: true, mobileRole: 'title', minWidth: 180 },
  { key: 'level', label: t('engagement.columns.state'), sortable: true, mobileRole: 'lead', width: 140 },
  { key: 'daily', label: t('engagement.columns.daily'), sortable: true, mobileRole: 'pair', width: 110 },
  { key: 'runway', label: t('engagement.columns.balance'), sortable: true, mobileRole: 'pair', width: 150 },
  { key: 'p7', label: t('engagement.columns.p7'), sortable: true, mobileRole: 'corner', width: 140 },
  { key: 'next', label: t('engagement.columns.next'), sortable: true, mobileRole: 'block', width: 200 },
])
const cards = computed<Array<{ key: string; icon: IconName; label: string; figure: string; caption: string }>>(() => {
  const s = overview.value?.summary
  if (!s) return []
  return [
    { key: 'topups-7d', icon: 'trendingUp', label: t('engagement.stats.topups7'), figure: t('engagement.people', { count: s.expected_topups_7d.toFixed(1) }), caption: t('engagement.stats.topups7Caption', { count: s.likely_topup_7d }) },
    { key: 'amount-30d', icon: 'banknote', label: t('engagement.stats.amount30'), figure: formatCny(s.expected_topup_amount_30d), caption: t('engagement.stats.amount30Caption') },
    { key: 'spend-30d', icon: 'chartBar', label: t('engagement.stats.spend30'), figure: formatCny(s.expected_spend_30d), caption: t('engagement.stats.spend30Caption', { amount: formatCny(s.expected_balance_spend_30d) }) },
    { key: 'deplete-7d', icon: 'exclamationTriangle', label: t('engagement.stats.deplete7'), figure: t('engagement.people', { count: s.deplete_7d }), caption: t('engagement.stats.deplete7Caption', { amount: formatCny(s.balances) }) },
  ]
})
function focused() { if (!document.hidden && !loading.value && !refitting.value) void reload() }
onMounted(() => {
  void reload()
  timer = setInterval(focused, 60_000)
  window.addEventListener('focus', focused)
})
onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  if (timer) clearInterval(timer)
  window.removeEventListener('focus', focused)
})
</script>
