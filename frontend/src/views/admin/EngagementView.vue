<template>
  <AppLayout>
    <div class="ag-set">
      <!-- A failed read says so with its way back: a band over the figures on screen, or the page's one frame when there are none. -->
      <ReadFailed v-if="error && overview" :message="[error, reason].filter(Boolean).join(' · ')" :busy="loading || refitting" @retry="reload">{{ t('engagement.retry') }}</ReadFailed>
      <PageLoading v-if="loading && !overview" />
      <EmptyState v-else-if="error && !overview" role="alert" retry :title="error" :description="reason" @retry="reload" />
      <template v-if="overview">
        <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4">
          <div v-for="card in cards" :key="card.key" :data-testid="`engagement-stat-${card.key}`">
            <dt>{{ card.label }}</dt>
            <dd>{{ card.figure }}</dd>
            <dd class="ag-figure-note" :title="card.hint">{{ card.caption }}</dd>
          </div>
        </dl>
        <EngagementOverviewCharts :overview="overview" />

        <!-- The customers, a part of their own: find on the left, read again on the right, the views over their list. -->
        <section ref="customerList" class="ag-part" aria-labelledby="engagement-customers-title">
          <TitleCard :level="2" title-id="engagement-customers-title" :title="t('engagement.overview.customers')">
            <template #left>
              <label v-if="customers.length" class="ag-fill ag-record-search">
                <Icon class="ag-fill-mark" name="search" size="sm" aria-hidden="true" />
                <input v-model="search" type="search" class="input ag-fill" maxlength="200" :aria-label="t('engagement.searchPlaceholder')" :placeholder="t('engagement.searchFields')" />
              </label>
            </template>
            <template #right>
              <RefreshStamp :loading="loading || refitting" :title="`${t('engagement.computedAt', { time: clock(overview.computed_at) })} · ${t('engagement.overview.autoUpdate')}`" @refresh="reload">
                <time :datetime="overview.computed_at" :title="`${t('engagement.computedAt', { time: clock(overview.computed_at) })} · ${t('engagement.overview.autoUpdate')}`">{{ clock(overview.computed_at) }}</time>
              </RefreshStamp>
            </template>
          </TitleCard>
          <span v-if="customers.length" class="sr-only" role="status">{{ t('engagement.overview.showing', { shown: rows.length, total: customers.length }) }}</span>
          <ViewTabs v-if="customers.length" v-model="filter" :tabs="filterTabs" :label="t('engagement.filters.label')" id-base="engagement-filter" show-zero />
          <EmptyState v-if="!customers.length" :title="t('engagement.empty')" :description="t('engagement.emptyNote')" />
          <ListFrame v-else :cards="compactCards">
            <div :id="`engagement-filter-panel-${filter}`" role="tabpanel" :aria-labelledby="`engagement-filter-tab-${filter}`">
              <DataTable :cards="compactCards" :columns="columns" :data="rows" row-key="user_id" default-sort-key="p7"
                default-sort-order="desc" sort-storage-key="ag-engagement-sort" clickable-rows @row-click="open">
                <template #cell-email="{ row, mobile }">
                  <div class="ag-cell-lines">
                    <button type="button" class="engagement-customer" :title="row.username ? `${row.email} · ${row.username}` : row.email" :aria-label="t('engagement.overview.openCustomer', { email: row.email })" @click.stop="open(row)"><span class="ag-cell-link"><template v-if="mobile"><template v-for="(part, index) in breakAfter(row.email)" :key="index">{{ part }}<wbr /></template></template><template v-else>{{ row.email }}</template></span></button>
                    <span class="ag-cell-note" data-testid="engagement-profile">{{ t('engagement.profileLine', { segment: t(`engagement.segments.${row.profile.segment}`), value: row.profile.value_class }) }}</span>
                  </div>
                </template>
                <template #cell-score="{ row }">
                  <div class="ag-cell-lines">
                    <span class="badge engagement-state" :class="conditionBadge(row.condition)">{{ t(`engagement.conditions.${row.condition}`) }}</span>
                    <span class="ag-cell-note">{{ t('engagement.outlook', { days: days(row.forecast.active_days_7d) }) }}</span>
                  </div>
                </template>
                <template #cell-daily="{ row }"><span>{{ formatCny(row.expected_daily_spend) }}</span></template>
                <template #cell-runway="{ row }">
                  <div class="ag-cell-lines"><span>{{ formatCny(row.balance) }}</span><span class="ag-cell-note">{{ runwayText(t, row.runway_days) }}</span></div>
                </template>
                <template #cell-p7="{ row }">
                  <div class="engagement-chance" :title="chanceDetail(row)">
                    <strong :data-testid="`engagement-p7-${row.user_id}`">{{ percent(row.forecast.p_topup_7d) }}</strong>
                    <span class="ag-meter" data-size="sm" aria-hidden="true"><span class="ag-meter-track"><span class="ag-meter-fill" :style="{ width: `${Math.round(row.forecast.p_topup_7d * 100)}%` }" /></span></span>
                  </div>
                </template>
                <template #cell-next="{ row }">
                  <div class="ag-cell-lines" :title="nextDetail(row)">
                    <span>{{ nextTopupText(t, row.forecast.next_topup_days) }}</span>
                    <span class="ag-cell-note">{{ row.last_topup_at ? t('engagement.lastTopup', { last: formatRelativeTime(row.last_topup_at) }) : t('engagement.neverToppedUp') }}</span>
                  </div>
                </template>
                <template #empty><EmptyState compact :title="t('engagement.noMatch')" /></template>
              </DataTable>
            </div>
          </ListFrame>
        </section>
        <EngagementModelCard data-testid="engagement-model" :overview="overview" :busy="loading || refitting" :refitting="refitting" @refit="refit" />
      </template>
      <EngagementCustomerDialog :user-id="selected" @close="selected = null" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshStamp from '@/components/admin/dashboard/RefreshStamp.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import ReadFailed from '@/components/admin/dashboard/ReadFailed.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from '@/components/common/types'
import EngagementCustomerDialog from '@/components/admin/engagement/EngagementCustomerDialog.vue'
import EngagementOverviewCharts from '@/components/admin/engagement/EngagementOverviewCharts.vue'
import EngagementModelCard from '@/components/admin/engagement/EngagementModelCard.vue'
import { conditionBadge, days, driverText, matchesFilter, matchesSearch, nextTopupText, percent, rangeCny, roughCny, runwayText, type EngagementFilter } from '@/components/admin/engagement/engagement'
import { engagementAPI, type EngagementCustomer, type EngagementOverview } from '@/api/admin/engagement'
import { useCompactCards } from '@/composables/useCompactCards'
import { formatCny } from '@/utils/currency'
import { formatRelativeTime } from '@/utils/format'

const { t, locale } = useI18n()
const overview = ref<EngagementOverview | null>(null)
const loading = ref(false)
const refitting = ref(false)
const error = ref('')
/** The server's own setting behind the error, when that is what stopped it. */
const reason = ref('')
const filter = ref<EngagementFilter>('all')
const search = ref('')
const selected = ref<number | null>(null)
const customerList = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(customerList)
const filterOptions: EngagementFilter[] = ['all', 'likely', 'deplete', 'recall', 'convert']
let controller: AbortController | undefined
let timer: ReturnType<typeof setInterval> | undefined
let disposed = false

function failed(e: unknown) {
  const status = (e as { status?: number; response?: { status?: number } })?.status ?? (e as { response?: { status?: number } })?.response?.status
  error.value = status === 503 ? t('engagement.disabled') : t('engagement.loadFailed')
  reason.value = status === 503 ? 'ENGAGEMENT_DISABLED' : ''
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

function nextDetail(row: EngagementCustomer) {
  return t('engagement.nextDetail', { amount: formatCny(row.typical_topup), last: row.last_topup_at ? formatRelativeTime(row.last_topup_at) : t('engagement.never') })
}
/** The chance's own interval, then what moves it most. */
function chanceDetail(row: EngagementCustomer) {
  const { p_topup_7d_low: low, p_topup_7d_high: high } = row.forecast
  const reasons = (row.drivers ?? []).map((driver) => `${driver.effect > 0 ? '↑' : '↓'} ${driverText(t, driver, row.topups)}`)
  return [`${t('engagement.stats.interval')} ${percent(low)} – ${percent(high)}`, ...reasons].join('\n')
}
function open(row: EngagementCustomer) { selected.value = row.user_id }
function clock(at: string): string { return new Date(at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }) }
const customers = computed(() => overview.value?.customers ?? [])
const counts = computed(() => Object.fromEntries(filterOptions.map((option) => [option, customers.value.filter((c) => matchesFilter(c, option)).length])) as Record<EngagementFilter, number>)
const filterTabs = computed(() => filterOptions.map((option) => ({ value: option, label: t(`engagement.filters.${option}`), count: counts.value[option], testid: `engagement-filter-${option}` })))
const rows = computed(() => customers.value.filter((c) => matchesFilter(c, filter.value) && matchesSearch(c, search.value))
  .map((c) => ({ ...c, p7: c.forecast.p_topup_7d, next: c.forecast.next_topup_days ?? Infinity, daily: c.expected_daily_spend, runway: c.runway_days ?? Infinity })))
const columns = computed<Column[]>(() => [
  { key: 'email', label: t('engagement.columns.customer'), sortable: true, mobileRole: 'title', width: 150 },
  { key: 'score', label: t('engagement.columns.state'), sortable: true, mobileRole: 'pair', width: 92 },
  { key: 'daily', label: t('engagement.columns.daily'), sortable: true, mobileRole: 'pair', width: 84, numeric: true },
  { key: 'runway', label: t('engagement.columns.balance'), sortable: true, mobileRole: 'pair', width: 88 },
  { key: 'p7', label: t('engagement.columns.p7'), sortable: true, mobileRole: 'corner', width: 84 },
  { key: 'next', label: t('engagement.columns.next'), sortable: true, mobileRole: 'pair', width: 90 },
])
const cards = computed<Array<{ key: string; label: string; figure: string; caption: string; hint?: string }>>(() => {
  const s = overview.value?.summary
  if (!s) return []
  return [
    { key: 'topups-7d', label: t('engagement.stats.topups7'), figure: t('engagement.people', { count: s.expected_topups_7d.toFixed(1) }), caption: t('engagement.stats.topups7Caption', { count: s.likely_topup_7d }) },
    { key: 'amount-30d', label: t('engagement.stats.amount30'), figure: roughCny(s.topup_amount_30d.mean), caption: rangeCny(s.topup_amount_30d), hint: t('engagement.stats.interval') },
    { key: 'spend-30d', label: t('engagement.stats.spend30'), figure: roughCny(s.spend_30d.mean), caption: rangeCny(s.spend_30d), hint: t('engagement.stats.interval') },
    { key: 'deplete-7d', label: t('engagement.stats.deplete7'), figure: t('engagement.people', { count: s.deplete_7d }), caption: t('engagement.stats.deplete7Caption', { amount: roughCny(s.balances) }) },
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

<style scoped>
/* One line for the address, one for who they are: every row is as high as the next. The whole address opens with the row. */
:root body .engagement-customer:not(#ag) { display: block; max-width: 100%; padding: 0; border: 0; background: transparent !important; text-align: left; }
:root body .engagement-customer > span:not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A card shows the whole address, and its state stands on the line of the figures beside it. */
:root body .data-card-list .engagement-customer > span:not(#ag) { white-space: normal; }
:root body .data-card-list .engagement-state:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); }
.engagement-chance { display: grid; justify-items: center; gap: var(--ag-space-02); }
.engagement-chance > .ag-meter { width: var(--ag-space-12); }
</style>
