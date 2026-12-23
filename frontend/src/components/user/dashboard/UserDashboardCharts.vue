<template>
  <div class="space-y-6" data-testid="account-insights-charts">
    <div class="account-chart-columns" data-testid="account-chart-columns">
      <section ref="comparisonRoot" class="card min-w-0 account-trends" data-testid="account-trends" tabindex="0" :aria-label="t('accountInsights.charts.compareLabel')" aria-describedby="account-trend-help" @keydown="onKeydown">
        <section class="account-trend-panel" data-testid="account-spending-trend">
          <div class="account-trend-heading">
            <h3>{{ t('accountInsights.charts.spendTrend') }}</h3>
            <p :title="t('accountInsights.stats.includesSubscription')">{{ t('accountInsights.charts.actualSpendInRange') }}: <strong>{{ formatMoney(actualSpendInRangeUsd) }}</strong></p>
          </div>
          <p class="account-trend-hint">{{ t('accountInsights.charts.compareHint') }}</p>
          <div class="account-trend-canvas">
            <LoadingSpinner v-if="loading && !costData" class="mx-auto" />
            <Line v-else-if="costData" :data="costData" :options="costOptions" :plugins="costPlugins" :update-mode="updateMode" role="img" :aria-label="t('accountInsights.charts.spendTrend')" />
            <EmptyState v-else shape="plot" :title="t('accountInsights.charts.noData')" />
          </div>
        </section>
        <section class="account-trend-panel account-token-panel" data-testid="account-token-trend">
          <div class="account-trend-heading"><h3>{{ t('admin.dashboard.tokenUsageTrend') }}</h3></div>
          <TokenUsageTrend :trend-data="orderedTrend" :labels="labels" :loading="loading && !trend.length" :embedded="true" :comparison="tokenComparison" />
        </section>
        <!-- Each unit has its own array: token types together, and money in a separate read-only list.
             The selected day stays linked across the two plots and both readouts. -->
        <div class="account-trend-key" data-testid="account-trend-readout">
          <ChartKey v-for="section in [...keySections].reverse()" :key="section.key" :layout="section.key === 'tokens' ? 'cells' : 'list'"
            :sections="[section]" :caption="`${section.title} · ${keyCaption}`" :footer="section.key === 'tokens' ? keyFooter : ''"
            :label="section.title" :toggle="section.key === 'tokens'" @toggle="toggleKey" />
          <p id="account-trend-help" class="account-trend-help">{{ t('accountInsights.charts.compareHelp') }}</p>
          <p class="sr-only" aria-live="polite" aria-atomic="true">{{ liveText }}</p>
        </div>
        <details v-if="trend.length" class="border-t p-4 text-xs" data-testid="account-trend-table">
          <summary class="cursor-pointer">{{ t('accountInsights.charts.viewData') }}</summary>
          <div class="mt-3 overflow-x-auto">
            <table class="w-full text-right tabular-nums">
              <thead><tr class="border-b"><th class="px-2 py-2 text-left">{{ t('accountInsights.charts.date') }}</th><th class="px-2 py-2">{{ t('accountInsights.stats.actualCost') }}</th><th v-for="series in tokenSeries" :key="series.key" class="px-2 py-2">{{ t(`accountInsights.charts.${series.label}`) }}</th></tr></thead>
              <tbody><tr v-for="point in orderedTrend" :key="point.date" class="border-b"><td class="whitespace-nowrap px-2 py-2 text-left">{{ point.date }}</td><td class="whitespace-nowrap px-2 py-2">{{ formatMoney(point.actual_cost) }}</td><td v-for="series in tokenSeries" :key="series.key" class="px-2 py-2">{{ formatNumberLocaleString(point[series.key]) }}</td></tr></tbody>
            </table>
          </div>
        </details>
      </section>
      <!-- Golden section: trends take 61.8%; model and group distribution share the 38.2% column, so neither side is left
           empty. The column is a size container, so the distribution cards stack their charts above their tables. -->
      <div class="account-models">
        <ModelDistributionChart class="account-model-card" :model-stats="models" :loading="loading" :enable-breakdown="false" :enable-ranking-view="false" :show-source-toggle="false" :show-account-cost="false" />
        <GroupDistributionChart class="account-group-distribution" layout="donut" :group-stats="groups" :loading="loading" :enable-breakdown="false" :show-account-cost="false" />
      </div>
    </div>
    <div class="sr-only" aria-live="polite">{{ tableSummary }}</div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useLiveChartMotion } from '@/composables/useLiveChartMotion'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler, type ChartOptions } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { shareText, useChartKey, type ChartKeySection } from '@/components/charts/chartKey'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import GroupDistributionChart from '@/components/charts/GroupDistributionChart.vue'
import { comparisonDashes, comparisonMaximum, comparisonScales, comparisonTickIndices, createTrendComparison } from '@/components/charts/trendComparison'
import { currencyRate } from '@/utils/currency'
import { formatNumberLocaleString } from '@/utils/format'
import { formatUsageCount, formatUsageMoney } from '@/utils/usageDisplay'
import type { GroupStat, ModelStat, TrendDataPoint, UsageStatsResponse } from '@/types'
import type { DashboardRange } from './insights/types'
import { accountGroupContrastPlugin } from './insights/groupContrastPlugin'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler, accountGroupContrastPlugin)
const props = defineProps<{ loading: boolean; range: DashboardRange; trend: TrendDataPoint[]; models: ModelStat[]; groups: GroupStat[]; rangeStats: UsageStatsResponse | null }>()
const { t } = useI18n()
// A refresh moves the line instead of dimming and redrawing it (owner, 6 December).
const { updateMode, animation } = useLiveChartMotion(() => props.trend)
const comparisonRoot = ref<HTMLElement | null>(null)
const { width } = useElementSize(comparisonRoot)
const tokenSeries = [
  { key: 'input_tokens', label: 'input' }, { key: 'output_tokens', label: 'output' },
  { key: 'cache_creation_tokens', label: 'cacheCreation' }, { key: 'cache_read_tokens', label: 'cacheRead' },
] as const
const orderedTrend = computed(() => [...props.trend].sort((a, b) => a.date.localeCompare(b.date)))
const labels = computed(() => orderedTrend.value.map(point => point.date))
const selectedIndex = ref<number | null>(null)
const selectedPoint = computed(() => selectedIndex.value === null ? null : orderedTrend.value[selectedIndex.value] || null)
const hiddenSeries = ref<number[]>([])
function select(index: number | null) { selectedIndex.value = index; pair.select(index) }
const pair = createTrendComparison(select)
// Each chart tells the key what it drew (ink and dash, after the chart theme), so a swatch is always its line.
const spendKey = useChartKey()
const tokenKey = useChartKey()
const costPlugins = [pair.plugin, spendKey.plugin]
const tokenPlugins = [pair.plugin, tokenKey.plugin]
// Charts carry no axis titles (chartTheme.ts), so the gutter only holds tick labels such as "¥12.5K". 56px is the
// floor; the pair's gutter is the wider label either chart measured, one for both, so their dates stay aligned.
const layout = computed(() => ({ labels: labels.value, tickIndices: comparisonTickIndices(labels.value.length, width.value - 32), gutter: 56, gutters: pair.gutters }))
const tokenComparison = computed(() => ({ layout: { ...layout.value, maximum: comparisonMaximum(orderedTrend.value.flatMap(point => tokenSeries.map(series => Number(point[series.key])))) }, plugins: tokenPlugins }))
const actualSpendInRangeUsd = computed(() => {
  const rawTotal = props.rangeStats?.total_actual_cost
  if (rawTotal != null && Number.isFinite(Number(rawTotal))) return Number(rawTotal)
  return orderedTrend.value.reduce((total, point) => total + (Number.isFinite(Number(point.actual_cost)) ? Number(point.actual_cost) : 0), 0)
})
const formatMoney = (value: number | null | undefined) => {
  const usd = value == null ? NaN : Number(value)
  if (!Number.isFinite(usd)) return '—'
  return currencyRate.value ? formatUsageMoney(usd) : `$${usd.toFixed(4)}`
}
const costData = computed(() => !orderedTrend.value.length ? null : {
  labels: labels.value,
  datasets: [{ label: t('accountInsights.charts.actual'), data: orderedTrend.value.map(point => typeof point.actual_cost === 'number' && Number.isFinite(point.actual_cost) ? point.actual_cost : null), borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, fill: false, tension: 0.15 }],
})
const costOptions = computed<ChartOptions<'line'>>(() => ({
  responsive: true, maintainAspectRatio: false, animation: animation(),
  layout: { padding: { top: 8, right: 18, bottom: 0, left: 0 } },
  interaction: { intersect: false, mode: 'index' },
  plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.dataset.label}: ${formatMoney(Number(context.raw))}` } } },
  // The currency rides on each tick (formatUsageMoney's symbol), since the axis has no title.
  scales: comparisonScales({ ...layout.value, maximum: comparisonMaximum(orderedTrend.value.map(point => Number(point.actual_cost))) }, value => {
    const converted = currencyRate.value ? value * currencyRate.value.cnyPerUsd : value
    const symbol = currencyRate.value ? '¥' : '$'
    return `${symbol}${converted >= 1000 ? `${(converted / 1000).toFixed(1)}K` : Number(converted.toFixed(2)).toLocaleString()}`
  }),
}))
function toggleSeries(index: number) {
  hiddenSeries.value = hiddenSeries.value.includes(index) ? hiddenSeries.value.filter(value => value !== index) : [...hiddenSeries.value, index]
  pair.setHidden(hiddenSeries.value)
}
function toggleKey(key: string) {
  const index = tokenSeries.findIndex(series => series.key === key)
  if (index >= 0) toggleSeries(index)
}
/** The key's figures: the selected day's, or the range's totals. */
const tokenFigure = (key: (typeof tokenSeries)[number]['key']) => selectedPoint.value
  ? Number(selectedPoint.value[key]) || 0
  : orderedTrend.value.reduce((sum, point) => sum + (Number.isFinite(Number(point[key])) ? Number(point[key]) : 0), 0)
const visibleTokenTotal = computed(() => tokenSeries.reduce((sum, series, index) => sum + (hiddenSeries.value.includes(index) ? 0 : tokenFigure(series.key)), 0))
const keyCaption = computed(() => selectedPoint.value?.date ?? t('admin.dashboard.tokenTrend.range'))
const keySections = computed<ChartKeySection[]>(() => [
  {
    key: 'spend',
    title: t('accountInsights.charts.spendTrend'),
    valueLabel: t('accountInsights.charts.actual'),
    rows: [{ key: 'actual_cost', label: t('accountInsights.charts.actual'), value: formatMoney(selectedPoint.value ? selectedPoint.value.actual_cost : actualSpendInRangeUsd.value), colour: spendKey.styles.value[0]?.colour || 'var(--ag-ink)', dash: spendKey.styles.value[0]?.dash ?? [], toggle: false }],
  },
  {
    key: 'tokens',
    title: t('admin.dashboard.tokenUsageTrend'),
    valueLabel: 'Token',
    shareLabel: t('admin.dashboard.userTrend.share'),
    rows: tokenSeries.map((series, index) => {
      const value = tokenFigure(series.key)
      const hidden = hiddenSeries.value.includes(index)
      return { key: series.key, label: t(`accountInsights.charts.${series.label}`), value: formatUsageCount(value), share: hidden ? '' : shareText(value, visibleTokenTotal.value), colour: tokenKey.styles.value[index]?.colour || `var(--ag-series-${index + 1})`, dash: tokenKey.styles.value[index]?.dash ?? comparisonDashes[index]!.split(' ').filter(Boolean).map(Number), hidden }
    }),
  },
])
const keyFooter = computed(() => {
  const read = tokenFigure('cache_read_tokens')
  const prompt = tokenFigure('input_tokens') + read + tokenFigure('cache_creation_tokens')
  return t('admin.dashboard.tokenTrend.summary', { rate: prompt > 0 ? `${(read / prompt * 100).toFixed(1)}%` : '—', total: formatUsageCount(tokenSeries.reduce((sum, series) => sum + tokenFigure(series.key), 0)) })
})
/** Read out for keyboard selection: the day and its figures. */
const liveText = computed(() => selectedPoint.value
  ? `${selectedPoint.value.date}: ${t('accountInsights.charts.actual')} ${formatMoney(selectedPoint.value.actual_cost)}, ${tokenSeries.map(series => `${t(`accountInsights.charts.${series.label}`)} ${formatNumberLocaleString(selectedPoint.value![series.key])}`).join(', ')}`
  : '')
function onKeydown(event: KeyboardEvent) {
  if (event.target !== comparisonRoot.value || !labels.value.length) return
  let next = selectedIndex.value ?? 0
  if (event.key === 'ArrowRight') next = Math.min(labels.value.length - 1, next + 1)
  else if (event.key === 'ArrowLeft') next = Math.max(0, next - 1)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = labels.value.length - 1
  else if (event.key === 'Escape') { event.preventDefault(); select(null); return }
  else return
  event.preventDefault(); select(next)
}
watch(() => props.trend, () => select(null))
const tableSummary = computed(() => `${formatNumberLocaleString(props.models.length)} ${t('accountInsights.charts.model')}, ${formatNumberLocaleString(props.groups.length)} ${t('accountInsights.charts.group')}`)
</script>

<style scoped>
.account-chart-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; align-items: stretch; }
.account-trends { display: flex; flex-direction: column; }
.account-trend-panel { min-width: 0; padding: 15px 24px; }
.account-token-panel { border-top: 1px solid var(--ag-rule); }
.account-trend-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; min-height: 24px; font-size: 12px; }
.account-trend-heading h3 { font-weight: 650; }
.account-trend-heading p { font-size: 12px; }
.account-trend-hint { margin: 4px 0 8px; font-size: 12px; line-height: 19px; }
.account-trend-key { display: grid; gap: 9px; border-top: 1px solid var(--ag-rule); padding: 12px 24px 15px; }
.account-trend-help { font-size: 12px; line-height: 19px; }
@media (max-width: 639px) { .account-trend-key { padding: 12px 19px; } }
/* The frame clips its canvas: Chart.js resizes on the next observer tick, so for a frame after the layout narrows (the
   sidebar now snaps rather than sliding) the old, wider canvas would otherwise widen the page. */
.account-trend-canvas, :deep(.account-token-embedded .ag-token-canvas) { position: relative; height: 240px; min-height: 240px; overflow: clip; }
.account-trend-canvas > canvas, :deep(.account-token-embedded .ag-token-canvas > canvas) { position: absolute; inset: 0; }
.account-chart-empty { display: flex; height: 100%; align-items: center; justify-content: center; font-size: 14px; }
.account-trends table th:not(:first-child) { text-align: right; }
@media (min-width: 640px) { .account-trend-canvas, :deep(.account-token-embedded .ag-token-canvas) { height: 260px; min-height: 260px; } }
.account-models { display: flex; flex-direction: column; gap: 24px; min-width: 0; container-type: inline-size; }
.account-models > :deep(.card) { min-width: 0; }
.account-models > :deep(.account-group-distribution) { flex: 1 1 auto; }
/* In the narrow column the distribution cards put their chart above their table. */
@container (max-width: 560px) {
  .account-models :deep(.sm\:flex-row) { flex-direction: column; align-items: stretch; }
  .account-models :deep(.h-48.w-48) { align-self: center; }
  .account-models :deep(.max-h-48) { max-height: none; }
  /* When the column stretches beside the trends, the group doughnut grows into the height instead of leaving it blank. */
  .account-models > :deep(.account-group-distribution) { display: flex; flex-direction: column; }
  .account-models :deep(.account-group-distribution > .sm\:flex-row) { flex: 1 1 auto; }
  .account-models :deep(.account-group-distribution .h-48.w-48) { position: relative; flex: 1 1 0; align-self: stretch; width: auto; height: auto; min-height: 12rem; }
  .account-models :deep(.account-group-distribution .h-48.w-48 > canvas) { position: absolute; inset: 0; }
  .account-models :deep(.account-group-distribution .max-h-48) { flex: none; }
}
@media (min-width: 1280px) { .account-chart-columns { grid-template-columns: minmax(0, 1.618fr) minmax(0, 1fr); } }
</style>
