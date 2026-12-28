<template>
  <!-- Totals with their daily averages, then the four measures of the period; its notable days in one table; the days
       themselves, plot and key as halves; at the foot where the use went. -->
  <BaseDialog :show="show" :title="stats ? `${t('admin.accounts.usageStatistics')} · ${t('admin.accounts.stats.period', { days: stats.summary.days })}` : t('admin.accounts.usageStatistics')" width="extra-wide" @close="handleClose">
    <div class="ag-sections">
      <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>

      <template v-else-if="stats">
        <SetSection :title="account?.name ?? ''" bare>
          <dl class="ag-figures ag-rooms" data-pair style="--ag-rooms: 4">
            <div v-for="total in totals" :key="total.label">
              <dt>{{ total.label }}</dt><dd>{{ total.value }}</dd>
              <dd class="ag-figure-note" :title="t('admin.accounts.stats.basedOnActualDays', { days: stats.summary.actual_days_used })">{{ t('admin.accounts.stats.perDay', { value: total.daily }) }}</dd>
            </div>
            <div><dt>{{ t('admin.accounts.stats.standardCost') }}</dt><dd>¥{{ formatCost(stats.summary.total_standard_cost) }}</dd></div>
            <div><dt>{{ t('admin.accounts.stats.avgResponseTime') }}</dt><dd>{{ formatDuration(stats.summary.avg_duration_ms) }}</dd></div>
            <div :class="{ 'ag-stats-wide': stats.summary.total_upstream_errors == null }"><dt>{{ t('admin.accounts.stats.daysActive') }}</dt><dd>{{ stats.summary.actual_days_used }} / {{ stats.summary.days }}</dd></div>
            <div v-if="stats.summary.total_upstream_errors != null" data-testid="total-upstream-errors"><dt>{{ t('admin.accounts.stats.upstreamErrors') }}</dt><dd>{{ formatNumber(stats.summary.total_upstream_errors) }}</dd></div>
          </dl>
        </SetSection>

        <SetSection :title="t('admin.accounts.stats.notableDays')" bare>
          <DataTable :columns="dayColumns" :data="days" row-key="key">
            <template #cell-day="{ row }">
              <span class="ag-cell-lines"><span>{{ row.day }}</span><span class="ag-stats-date">{{ row.date }}</span></span>
            </template>
            <template #cell-errors="{ row, mobile }">
              <span v-if="row.errors != null" :data-testid="`${row.key}-upstream-errors`" :class="{ 'badge badge-danger': row.errors > 0 }">{{ mobile ? t('admin.accounts.stats.errorCount', { count: formatNumber(row.errors) }) : formatNumber(row.errors) }}</span>
              <span v-else-if="!mobile">—</span>
            </template>
          </DataTable>
        </SetSection>

        <!-- Usage trend: the key (ChartKey, §26) says each line's total for the range or the hovered time, outside the canvas -->
        <SetSection :title="t('admin.accounts.stats.usageTrend')" bare>
          <div v-if="trendChartData" class="ag-rooms" data-stack style="--ag-rooms: 2">
            <div class="ag-plot-body">
              <div class="ag-user-trend-plot">
                <Line :key="currencyRate?.cnyPerUsd" :aria-label="t('admin.accounts.stats.usageTrend')" :data="trendChartData" :options="lineChartOptions" :plugins="[key.plugin]" />
              </div>
            </div>
            <div class="ag-plot-key">
              <ChartKey ref="keyRoot" :sections="keySections" :caption="keyCaption" toggle @toggle="(index) => key.toggle(Number(index))" />
            </div>
          </div>
          <div v-else class="ag-room-state"><EmptyState shape="plot" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
        </SetSection>

        <ModelDistributionChart
          v-model:source="modelSource"
          :model-stats="stats.models"
          :upstream-model-stats="stats.upstream_models"
          :mapping-model-stats="stats.mapping_models"
          :show-source-toggle="true"
          :loading="false"
          v-bind="period"
          :filters="{ account_id: account?.id }"
        />

        <div class="ag-rooms" data-stack style="--ag-rooms: 2">
          <EndpointDistributionChart :endpoint-stats="stats.endpoints || []" :loading="false" :title="t('usage.inboundEndpoint')" />
          <EndpointDistributionChart :endpoint-stats="stats.upstream_endpoints || []" :loading="false" :title="t('usage.upstreamEndpoint')" />
        </div>
      </template>

      <!-- No Data State -->
      <div v-else class="ag-room-state"><EmptyState shape="plot" :title="t('admin.accounts.stats.noData')" /></div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, useKeyFocus, type ChartKeySection } from '@/components/charts/chartKey'
import { cnyCost, currencyRate } from '@/utils/currency'

import { ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line } from '@/components/charts/runtime'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import EndpointDistributionChart from '@/components/charts/EndpointDistributionChart.vue'
import DataTable from '@/components/common/DataTable.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { Column } from '@/components/common/types'
import { useAgChartPalette } from '@/composables/useAgChartPalette'
import { adminAPI } from '@/api/admin'
import type { Account, AccountUsageStatsResponse } from '@/types'
import { formatDateLocalInput, formatDateOnly } from '@/utils/format'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
)

const { t } = useI18n()

const props = defineProps<{
  show: boolean
  account: Account | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const loading = ref(false)
const stats = ref<AccountUsageStatsResponse | null>(null)
/** An account serves the final model, whatever name was asked for. */
const modelSource = ref<'requested' | 'upstream' | 'mapping'>('upstream')
/** The days these figures cover, for the users of a model. */
const period = computed(() => {
  const day = (back: number) => { const date = new Date(); date.setDate(date.getDate() - back); return formatDateLocalInput(date) }
  return { startDate: day((stats.value?.summary.days ?? 30) - 1), endDate: day(0) }
})

const palette = useAgChartPalette()

/** What the period came to, each with its day's average. */
const totals = computed(() => {
  const summary = stats.value?.summary
  if (!summary) return []
  return [
    { label: t('usage.accountBilled'), value: `¥${formatCost(summary.total_cost)}`, daily: `¥${formatCost(summary.avg_daily_cost)}` },
    { label: t('usage.userBilled'), value: `¥${formatCost(summary.total_user_cost)}`, daily: `¥${formatCost(summary.avg_daily_user_cost)}` },
    { label: t('admin.accounts.stats.requests'), value: formatNumber(summary.total_requests), daily: formatNumber(Math.round(summary.avg_daily_requests)) },
    { label: t('admin.accounts.stats.tokens'), value: formatTokens(summary.total_tokens), daily: formatTokens(Math.round(summary.avg_daily_tokens)) },
  ]
})

interface DayRow { key: string; day: string; date: string; cost: string; user: string; requests: string; tokens: string; errors?: number | null }
/** Today and the two peaks, in the same columns. */
const days = computed<DayRow[]>(() => {
  const summary = stats.value?.summary
  if (!summary) return []
  const row = (key: string, day: string, date: string | undefined, of: { cost: number; user_cost: number; requests: number; tokens?: number } | null, errors?: number | null): DayRow => ({
    key, day, date: date || '—',
    cost: of ? `¥${formatCost(of.cost)}` : '—', user: of ? `¥${formatCost(of.user_cost)}` : '—',
    requests: of ? formatNumber(of.requests) : '—', tokens: of?.tokens == null ? '—' : formatTokens(of.tokens), errors,
  })
  const none = { cost: 0, user_cost: 0, requests: 0, tokens: 0 }
  const peakDate = (peak: { date: string; label: string } | null) => (peak ? (peak.date ? formatDateOnly(peak.date) : peak.label) : undefined)
  return [
    row('today', t('admin.accounts.stats.today'), summary.today ? formatDateOnly(summary.today.date) : undefined, summary.today ?? none, summary.today_upstream_errors),
    row('cost', t('admin.accounts.stats.highestCostDay'), peakDate(summary.highest_cost_day), summary.highest_cost_day),
    row('requests', t('admin.accounts.stats.highestRequestDay'), peakDate(summary.highest_request_day), summary.highest_request_day),
  ]
})
const dayColumns = computed<Column[]>(() => [
  { key: 'day', label: t('admin.accounts.stats.date'), mobileRole: 'title' },
  { key: 'cost', label: t('usage.accountBilled'), mobileRole: 'pair', numeric: true },
  { key: 'user', label: t('usage.userBilled'), mobileRole: 'pair', numeric: true },
  { key: 'requests', label: t('admin.accounts.stats.requests'), mobileRole: 'pair', numeric: true },
  { key: 'tokens', label: t('admin.accounts.stats.tokens'), mobileRole: 'pair', numeric: true },
  ...(stats.value?.summary.today_upstream_errors != null ? [{ key: 'errors', label: t('admin.accounts.stats.upstreamErrors'), mobileRole: 'corner', numeric: true } as Column] : []),
])

// Line chart data
const trendChartData = computed(() => {
  if (!stats.value?.history?.length) return null

  // 运维监控关闭时后端不下发 upstream_errors，此时不画这条线。
  const history = stats.value.history
  const { series, crit } = palette.value
  const line = (label: string, data: number[], colour: string, yAxisID: 'y' | 'y1', borderDash?: number[]) =>
    ({ label, data, borderColor: colour, backgroundColor: colour, fill: false, tension: 0.3, yAxisID, ...(borderDash ? { borderDash } : {}) })
  return {
    labels: history.map((h) => h.label),
    datasets: [
      line(t('usage.accountBilled'), history.map((h) => h.actual_cost), series[0]!, 'y'),
      line(t('usage.userBilled'), history.map((h) => h.user_cost), series[2]!, 'y', [5, 5]),
      line(t('admin.accounts.stats.requests'), history.map((h) => h.requests), series[1]!, 'y1'),
      ...(stats.value.summary.total_upstream_errors != null
        ? [line(t('admin.accounts.stats.upstreamErrors'), history.map((h) => h.upstream_errors ?? 0), crit, 'y1')]
        : []),
    ]
  }
})

// The key: money lines in yuan, counts as whole numbers; totals for the range or the hovered time.
const key = useChartKey({ followHover: true })
const keyRoot = ref<{ $el?: HTMLElement } | null>(null)
const keyFocus = useKeyFocus(computed(() => keyRoot.value?.$el ?? null), () => (trendChartData.value?.labels ?? []) as string[], key)
const keyCaption = computed(() => (keyFocus.value === null ? t('chartKey.rangeTotal') : String(trendChartData.value?.labels[keyFocus.value] ?? '')))
const keySections = computed<ChartKeySection[]>(() => {
  const data = trendChartData.value
  if (!data) return []
  return [{ key: 'usage', title: t('admin.accounts.stats.usageTrend'), valueLabel: t('chartKey.total'), rows: datasetRows(data.datasets, key, keyFocus.value, (value, index) => {
    if (value === null) return '—'
    return (data.datasets[index] as { yAxisID?: string }).yAxisID === 'y' ? `¥${formatCost(value)}` : Math.round(value).toLocaleString()
  }) }]
})

// Line chart options with dual Y-axis
const lineChartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: {
    intersect: false,
    mode: 'index' as const
  },
  plugins: {
    // The key sits outside the canvas (ChartKey above the plot).
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (context: any) => `${context.dataset.label}: ${context.dataset.yAxisID === 'y' ? `¥${formatCost(context.raw)}` : formatNumber(context.raw)}`
      }
    }
  },
  // Money stands on the left with its sign, counts on the right.
  scales: {
    x: { grid: { display: false }, ticks: { color: palette.value.ink, font: { size: 12 }, maxRotation: 0, autoSkipPadding: 16 } },
    y: {
      type: 'linear' as const,
      position: 'left' as const,
      beginAtZero: true,
      grid: { color: palette.value.grid },
      ticks: { color: palette.value.ink, font: { size: 12 }, maxTicksLimit: 6, callback: (value: string | number) => '¥' + formatCost(Number(value)) }
    },
    y1: {
      type: 'linear' as const,
      position: 'right' as const,
      beginAtZero: true,
      grid: { drawOnChartArea: false },
      ticks: { color: palette.value.ink, font: { size: 12 }, maxTicksLimit: 6, callback: (value: string | number) => formatNumber(Number(value)) }
    }
  }
}))

const loadStats = async () => {
  if (!props.account) return

  loading.value = true
  try {
    stats.value = await adminAPI.accounts.getStats(props.account.id, 30)
  } catch (error) {
    console.error('Failed to load account stats:', error)
    stats.value = null
  } finally {
    loading.value = false
  }
}

// Load stats when modal opens
watch(
  () => props.show,
  async (newVal) => {
    if (newVal && props.account) {
      modelSource.value = 'upstream'
      await loadStats()
    } else {
      stats.value = null
    }
  },
  { immediate: true }
)

const handleClose = () => {
  emit('close')
}

// Format helpers
const formatCost = (value: number): string => {
  return cnyCost(value)
}

const formatNumber = (value: number): string => {
  if (value >= 1_000_000) {
    return (value / 1_000_000).toFixed(2) + 'M'
  } else if (value >= 1_000) {
    return (value / 1_000).toFixed(2) + 'K'
  }
  return value.toLocaleString()
}

const formatTokens = (value: number): string => {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const formatDuration = (ms: number): string => {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`
  }
  return `${Math.round(ms)}ms`
}
</script>

<style scoped>
:root body .ag-stats-date:not(#ag):not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
@media (max-width: 767px) { .ag-stats-wide { grid-column: 1 / -1; } }
</style>
