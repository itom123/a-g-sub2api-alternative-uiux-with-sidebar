<template>
  <AppLayout>
    <div class="ag-page ag-engagement">
      <TablePageLayout>
        <template #actions>
          <!-- The page's name is the header's (its h1 on desktop); the page opens with what it is and where it came from. -->
          <header class="ag-engagement-head">
            <p class="ag-engagement-lede">{{ t('engagement.lede') }}</p>
            <div class="ag-engagement-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-testid="engagement-refit" :disabled="loading || refitting" @click="refit">
                {{ refitting ? t('engagement.refitting') : t('engagement.refit') }}
              </button>
              <RefreshButton :loading="loading" @refresh="reload" />
            </div>
          </header>
          <p v-if="error" class="ag-engagement-error" role="alert">{{ error }}</p>
          <template v-if="overview">
            <DashboardStatGrid>
              <div v-for="card in cards" :key="card.key" class="card ag-pay-stat p-4" :data-testid="`engagement-stat-${card.key}`">
                <p class="ag-pay-stat-label text-xs font-medium text-gray-500 dark:text-gray-400">
                  <Icon :name="card.icon" size="sm" class="ag-pay-stat-icon" aria-hidden="true" />
                  <span>{{ card.label }}</span>
                </p>
                <p class="text-xl font-bold text-gray-900 dark:text-white">{{ card.figure }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ card.caption }}</p>
              </div>
            </DashboardStatGrid>
            <section class="ag-engagement-model" data-testid="engagement-model" :aria-label="t('engagement.model.title')">
              <p>
                <strong>{{ t('engagement.model.title') }}</strong>
                {{ modelSummary }}
                <span class="ag-engagement-muted">· {{ t('engagement.computedAt', { time: clock(overview.computed_at) }) }}</span>
              </p>
              <details>
                <summary>{{ t('engagement.model.details') }}</summary>
                <ul class="ag-engagement-method">
                  <li>{{ t('engagement.model.kept') }}</li>
                  <li>{{ activityLine }}</li>
                  <li>{{ spendLine }}</li>
                  <li>{{ hazardLine }}</li>
                  <li>{{ t('engagement.model.simulation', { paths: overview.paths }) }}</li>
                </ul>
                <table v-if="overview.model.topup.full" class="ag-engagement-coefficients">
                  <thead>
                    <tr><th scope="col">{{ t('engagement.model.coefficient') }}</th><th scope="col">{{ t('engagement.model.coefficientValue') }}</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="(feature, index) in overview.model.topup.features" :key="feature">
                      <td>{{ t(`engagement.features.${feature}`) }}</td>
                      <td class="tabular-nums">{{ signed(overview.model.topup.coefficients[index + 1] ?? 0) }}</td>
                    </tr>
                  </tbody>
                </table>
              </details>
            </section>
          </template>
        </template>
        <template #filters>
          <div class="ag-engagement-filters">
            <div class="ag-segmented" role="tablist" :aria-label="t('engagement.filters.label')">
              <button v-for="option in filterOptions" :key="option" type="button" role="tab" :aria-selected="filter === option"
                :data-testid="`engagement-filter-${option}`" @click="filter = option">
                {{ t(`engagement.filters.${option}`) }}<span class="ag-engagement-count tabular-nums">{{ counts[option] }}</span>
              </button>
            </div>
            <label class="ag-engagement-search">
              <span class="sr-only">{{ t('engagement.searchPlaceholder') }}</span>
              <input v-model="search" type="search" class="input" maxlength="200" :placeholder="t('engagement.searchPlaceholder')" />
            </label>
          </div>
        </template>
        <template #table>
          <DataTable :columns="columns" :data="rows" :loading="loading && !overview" row-key="user_id" default-sort-key="p7"
            default-sort-order="desc" sort-storage-key="ag-engagement-sort" clickable-rows @row-click="open">
            <template #cell-email="{ row }">
              <div class="ag-engagement-customer">
                <strong class="ag-user-email">{{ row.email }}</strong>
                <span v-if="row.username" class="ag-engagement-muted">{{ row.username }}</span>
                <!-- The strongest reason for the customer's chance; the dialog lists them all. -->
                <ul v-if="row.drivers?.length" class="ag-engagement-drivers" data-testid="engagement-driver">
                  <li :data-effect="row.drivers[0].effect > 0 ? 'up' : 'down'">{{ driverText(t, row.drivers[0]) }}</li>
                </ul>
              </div>
            </template>
            <template #cell-level="{ row }">
              <span class="ag-engagement-state">
                <SignalIcon :aspect="signal(row.condition)" :label="t(`engagement.conditions.${row.condition}`)" />
                {{ t(`engagement.conditions.${row.condition}`) }} · {{ t('engagement.level', { level: row.level }) }}
              </span>
            </template>
            <template #cell-daily="{ row }"><span class="tabular-nums">{{ formatCny(row.expected_daily_spend) }}</span></template>
            <template #cell-runway="{ row }">
              <div class="ag-engagement-stack">
                <span class="tabular-nums">{{ formatCny(row.balance) }}</span>
                <span class="ag-engagement-muted">{{ runwayText(t, row.runway_days) }}</span>
              </div>
            </template>
            <template #cell-p7="{ row }">
              <div class="ag-engagement-chance">
                <span class="tabular-nums" :data-testid="`engagement-p7-${row.user_id}`">{{ percent(row.forecast.p_topup_7d) }}</span>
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
            <template #empty>
              <EmptyState compact :title="overview?.customers.length ? t('engagement.noMatch') : t('engagement.empty')" />
            </template>
          </DataTable>
        </template>
      </TablePageLayout>
      <EngagementCustomerDialog :user-id="selected" @close="selected = null" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import type { Column } from '@/components/common/types'
import EngagementCustomerDialog from '@/components/admin/engagement/EngagementCustomerDialog.vue'
import {
  conditionTone, driverText, matchesFilter, matchesSearch, nextTopupText, percent, runwayText, type EngagementFilter,
} from '@/components/admin/engagement/engagement'
import { engagementAPI, type EngagementCondition, type EngagementCustomer, type EngagementOverview } from '@/api/admin/engagement'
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

function failed(e: unknown) {
  const status = (e as { status?: number; response?: { status?: number } })?.status ?? (e as { response?: { status?: number } })?.response?.status
  error.value = status === 503 ? t('engagement.disabled') : t('engagement.loadFailed')
}

async function reload() {
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  try {
    overview.value = await engagementAPI.getOverview(controller.signal)
    error.value = ''
  } catch (e) {
    if (!controller.signal.aborted) failed(e)
  } finally {
    loading.value = false
  }
}

async function refit() {
  refitting.value = true
  try {
    overview.value = await engagementAPI.refresh(true)
    error.value = ''
  } catch (e) {
    failed(e)
  } finally {
    refitting.value = false
  }
}

function open(row: EngagementCustomer) {
  selected.value = row.user_id
}

function signal(condition: EngagementCondition): 'go' | 'caution' | 'stop' {
  const tone = conditionTone(condition)
  return tone === 'good' ? 'go' : tone === 'warn' ? 'caution' : 'stop'
}

function signed(value: number): string {
  return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`
}

function clock(at: string): string {
  return new Date(at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
}

const customers = computed(() => overview.value?.customers ?? [])
const counts = computed(() => Object.fromEntries(filterOptions.map((option) => [option, customers.value.filter((c) => matchesFilter(c, option)).length])) as Record<EngagementFilter, number>)

/** The rows carry flat copies of the figures the table sorts by. */
const rows = computed(() => customers.value
  .filter((c) => matchesFilter(c, filter.value) && matchesSearch(c, search.value))
  .map((c) => ({
    ...c,
    p7: c.forecast.p_topup_7d,
    next: c.forecast.next_topup_days ?? 999,
    daily: c.expected_daily_spend,
    runway: c.runway_days ?? 9999,
  })))

// Fixed widths for the figures; the customer column takes what is left, so the table fits a desktop without scrolling.
const columns = computed<Column[]>(() => [
  { key: 'email', label: t('engagement.columns.customer'), sortable: true, mobileRole: 'title', minWidth: 200 },
  { key: 'level', label: t('engagement.columns.state'), sortable: true, mobileRole: 'lead', width: 170 },
  { key: 'daily', label: t('engagement.columns.daily'), sortable: true, mobileRole: 'pair', width: 110 },
  { key: 'runway', label: t('engagement.columns.balance'), sortable: true, mobileRole: 'pair', width: 170 },
  { key: 'p7', label: t('engagement.columns.p7'), sortable: true, mobileRole: 'corner', width: 140 },
  { key: 'next', label: t('engagement.columns.next'), sortable: true, mobileRole: 'pair', width: 220 },
])

const cards = computed<Array<{ key: string; icon: IconName; label: string; figure: string; caption: string }>>(() => {
  const s = overview.value?.summary
  if (!s) return []
  return [
    { key: 'topups-7d', icon: 'trendingUp', label: t('engagement.stats.topups7'), figure: t('engagement.people', { count: s.expected_topups_7d.toFixed(1) }),
      caption: t('engagement.stats.topups7Caption', { count: s.likely_topup_7d }) },
    { key: 'amount-30d', icon: 'dollar', label: t('engagement.stats.amount30'), figure: formatCny(s.expected_topup_amount_30d), caption: t('engagement.stats.amount30Caption') },
    { key: 'spend-30d', icon: 'chartBar', label: t('engagement.stats.spend30'), figure: formatCny(s.expected_spend_30d),
      caption: t('engagement.stats.spend30Caption', { amount: formatCny(s.expected_balance_spend_30d) }) },
    { key: 'deplete-7d', icon: 'exclamationTriangle', label: t('engagement.stats.deplete7'), figure: t('engagement.people', { count: s.deplete_7d }),
      caption: t('engagement.stats.deplete7Caption', { amount: formatCny(s.balances) }) },
  ]
})

const modelSummary = computed(() => {
  const m = overview.value?.model
  if (!m) return ''
  const bt = m.backtest
  const skill = bt.predictions > 0
    ? (bt.skill >= 0 ? t('engagement.model.better', { value: percent(bt.skill) }) : t('engagement.model.worse', { value: percent(-bt.skill) }))
    : ''
  if (bt.predictions === 0) return `${m.version} · ${t('engagement.model.noBacktest')}`
  return t('engagement.model.summary', { version: m.version, fitted: clock(m.fitted_at), days: bt.cutoffs, brier: bt.brier.toFixed(3), base: bt.base_brier.toFixed(3), skill })
})

const activityLine = computed(() => {
  const a = overview.value!.model.activity
  return t('engagement.model.activity', { alpha: a.alpha.toFixed(2), beta: a.beta.toFixed(2), gamma: a.gamma.toFixed(3), delta: a.delta.toFixed(2), users: a.users })
})

const spendLine = computed(() => {
  const m = overview.value!.model
  return t('engagement.model.spend', { p: m.spend.p.toFixed(2), q: m.spend.q.toFixed(2), gamma: m.spend.gamma.toFixed(2), zero: percent(m.spend.zero_share),
    days: m.windows.spend_days, half: m.windows.spend_half_life_days })
})

const hazardLine = computed(() => {
  const h = overview.value!.model.topup
  const rate = percent(h.base_rate)
  return h.full ? t('engagement.model.hazard', { rows: h.rows, events: h.events, rate }) : t('engagement.model.hazardBase', { rate, events: h.events })
})

function focused() {
  if (!document.hidden && !loading.value) void reload()
}

onMounted(() => {
  void reload()
  // The server recomputes every minute; the page follows while it is visible.
  timer = setInterval(focused, 60_000)
  window.addEventListener('focus', focused)
})

onBeforeUnmount(() => {
  controller?.abort()
  if (timer) clearInterval(timer)
  window.removeEventListener('focus', focused)
})
</script>
