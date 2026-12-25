<template>
  <!-- One question per chart. The page shows spend; the tokens tab under it shows what the spend was made of. Arrow keys
       walk the days, and the heading reads out the day that is picked. A day picked on one chart is marked on the other
       (owner, 5 December: "vertically comparable and … cross-referencing each other"), so the page gives both one pair. -->
  <section
    ref="root"
    class="account-trends"
    data-testid="account-insights-charts"
    tabindex="0"
    :aria-label="title"
    aria-describedby="account-trend-help"
    @keydown="onKeydown"
  >
    <div v-if="view === 'spend'" class="account-trend-panel account-room" data-testid="account-spending-trend">
      <header class="ag-title-card">
        <p class="ag-title-side account-trend-pick" data-testid="account-trend-pick"><template v-if="selectedPoint">{{ selectedPoint.date }}</template></p>
        <h3>{{ title }}</h3>
        <p class="ag-title-side account-trend-pick"><template v-if="selectedPoint">{{ formatMoney(selectedPoint.actual_cost) }}</template></p>
      </header>
      <div ref="plotRoom" class="account-room-body"><div class="account-trend-canvas">
        <LoadingSpinner v-if="loading && !costData" class="mx-auto" />
        <Line v-else-if="costData" :data="costData" :options="costOptions" :plugins="costPlugins" :update-mode="updateMode" role="img" :aria-label="title" />
        <EmptyState v-else shape="plot" compact :title="t('accountInsights.charts.noData')" />
      </div></div>
    </div>
    <div v-else class="ag-rooms account-trend-panel" style="--ag-rooms: 1" data-testid="account-token-trend">
      <!-- The plot stands under the spending plot with the same gutters, so a day is at the same place in both. -->
      <div class="ag-rooms" data-stack style="--ag-rooms: 2">
        <div ref="plotRoom" class="account-room-body"><TokenUsageTrend :trend-data="orderedTrend" :labels="labels" :loading="loading && !trend.length" :embedded="true" :comparison="tokenComparison" /></div>
        <div class="ag-plot-key" data-testid="account-trend-readout">
          <ChartKey :sections="[tokenSection]" :caption="keyCaption" :footer="keyFooter" :label="title" :toggle="true" @toggle="toggleKey" />
        </div>
      </div>
      <SetSection v-if="trend.length" v-model:open="dataOpen" bare :title="t('accountInsights.charts.viewData')" data-testid="account-trend-table">
        <NumberTable :columns="dataColumns" :rows="orderedTrend" />
      </SetSection>
    </div>
    <p id="account-trend-help" class="sr-only">{{ t('accountInsights.charts.compareHelp') }}</p>
    <p class="sr-only" aria-live="polite" aria-atomic="true">{{ liveText }}</p>
  </section>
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
import SetSection from '@/components/common/SetSection.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { shareText, useChartKey, type ChartKeySection } from '@/components/charts/chartKey'
import { comparisonDashes, comparisonMaximum, comparisonScales, comparisonTickIndices, createTrendComparison } from '@/components/charts/trendComparison'
import { currencyRate } from '@/utils/currency'
import { formatNumberLocaleString } from '@/utils/format'
import { formatUsageCount, formatUsageMoney } from '@/utils/usageDisplay'
import type { Column } from '@/components/common/types'
import type { TrendDataPoint } from '@/types'
import NumberTable from './NumberTable.vue'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)
const props = defineProps<{
  loading: boolean
  trend: TrendDataPoint[]
  view: 'spend' | 'tokens'
  /** Shared by the two charts of the page: one gutter, one marked day. A chart alone brings its own. */
  pair?: ReturnType<typeof createTrendComparison>
}>()
/** The marked day, by its place in the range. */
const selectedIndex = defineModel<number | null>('selected', { default: null })
const { t } = useI18n()
const title = computed(() => props.view === 'spend' ? t('accountInsights.charts.spendTrend') : t('admin.dashboard.tokenUsageTrend'))
// A refresh moves the line instead of dimming and redrawing it (owner, 6 December).
const { updateMode, animation } = useLiveChartMotion(() => props.trend)
const root = ref<HTMLElement | null>(null)
/** The room the plot stands in: the same width in both views, so both show the same dates. */
const plotRoom = ref<HTMLElement | null>(null)
const { width } = useElementSize(plotRoom)
const dataOpen = ref(false)
const tokenSeries = [
  { key: 'input_tokens', label: 'input' }, { key: 'output_tokens', label: 'output' },
  { key: 'cache_creation_tokens', label: 'cacheCreation' }, { key: 'cache_read_tokens', label: 'cacheRead' },
] as const
const orderedTrend = computed(() => [...props.trend].sort((a, b) => a.date.localeCompare(b.date)))
const labels = computed(() => orderedTrend.value.map(point => point.date))
const selectedPoint = computed(() => selectedIndex.value === null ? null : orderedTrend.value[selectedIndex.value] || null)
const hiddenSeries = ref<number[]>([])
const pair = props.pair ?? createTrendComparison(select)
/** The day last picked here: only the chart it was picked on reads it out. */
let own: number | null | undefined
const speaks = ref(false)
function select(index: number | null) { own = index; selectedIndex.value = index }
watch(selectedIndex, (index) => { speaks.value = index === own; own = undefined; pair.select(index) }, { immediate: true, flush: 'sync' })
// The page keeps the pair while the tab comes and goes; a key that starts with every box ticked starts with every line.
if (props.view === 'tokens') pair.setHidden([])
// Each chart tells the key what it drew (ink and dash, after the chart theme), so a swatch is always its line.
const spendKey = useChartKey()
const tokenKey = useChartKey()
const costPlugins = [pair.plugin, spendKey.plugin]
const tokenPlugins = [pair.plugin, tokenKey.plugin]
// Charts carry no axis titles (chartTheme.ts), so the gutter only holds tick labels such as "¥12.5K". 56px is the
// floor; the pair's gutter is the wider label either chart measured, one for both, so their dates stay aligned.
const layout = computed(() => ({ labels: labels.value, tickIndices: comparisonTickIndices(labels.value.length, width.value + 16), gutter: 56, gutters: pair.gutters }))
const tokenComparison = computed(() => ({ layout: { ...layout.value, maximum: comparisonMaximum(orderedTrend.value.flatMap(point => tokenSeries.map(series => Number(point[series.key])))) }, plugins: tokenPlugins }))
const formatMoney = (value: number | null | undefined) => {
  const usd = value == null ? NaN : Number(value)
  if (!Number.isFinite(usd)) return '—'
  return currencyRate.value ? formatUsageMoney(usd) : `$${usd.toFixed(4)}`
}
const costData = computed(() => !orderedTrend.value.length ? null : {
  labels: labels.value,
  datasets: [{ label: t('accountInsights.charts.actual'), data: orderedTrend.value.map(point => typeof point.actual_cost === 'number' && Number.isFinite(point.actual_cost) ? point.actual_cost : null), borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, fill: false, tension: 0.15 }],
})
// The day and its sum stand in the heading; a phone's heading has no room for them, so there the sum stands with the day
// on the axis (utils/chartTouch.ts).
const SPEND_READING = { agBeside: true, callbacks: { label: (context: { raw: unknown }) => formatMoney(Number(context.raw)) } }
const costOptions = computed<ChartOptions<'line'>>(() => {
  // Round steps in the currency on the axis, not in the ledger's.
  const rate = currencyRate.value?.cnyPerUsd ?? 1
  return {
  responsive: true, maintainAspectRatio: false, animation: animation(),
  layout: { padding: { top: 8, right: 56, bottom: 0, left: 0 } },
  interaction: { intersect: false, mode: 'index' },
  plugins: { legend: { display: false }, tooltip: SPEND_READING },
  // The currency rides on each tick (formatUsageMoney's symbol), since the axis has no title.
  scales: comparisonScales({ ...layout.value, maximum: comparisonMaximum(orderedTrend.value.map(point => Number(point.actual_cost) * rate)) / rate }, value => {
    const converted = currencyRate.value ? value * currencyRate.value.cnyPerUsd : value
    const symbol = currencyRate.value ? '¥' : '$'
    return `${symbol}${converted >= 1000 ? `${(converted / 1000).toFixed(1)}K` : Number(converted.toFixed(2)).toLocaleString()}`
  }),
  }
})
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
const tokenSection = computed<ChartKeySection>(() => ({
  key: 'tokens',
  title: t('admin.dashboard.tokenUsageTrend'),
  valueLabel: t('dashboard.tokens'),
  shareLabel: t('admin.dashboard.userTrend.share'),
  rows: tokenSeries.map((series, index) => {
    const value = tokenFigure(series.key)
    const hidden = hiddenSeries.value.includes(index)
    return { key: series.key, label: t(`accountInsights.charts.${series.label}`), value: formatUsageCount(value), share: hidden ? '' : shareText(value, visibleTokenTotal.value), colour: tokenKey.styles.value[index]?.colour || `var(--ag-series-${index + 1})`, dash: tokenKey.styles.value[index]?.dash ?? comparisonDashes[index]!.split(' ').filter(Boolean).map(Number), hidden }
  }),
}))
const dataColumns = computed<Column[]>(() => [
  { key: 'date', label: t('accountInsights.charts.date'), mobileRole: 'title' },
  ...tokenSeries.map((series): Column => ({ key: series.key, label: t(`accountInsights.charts.${series.label}`), formatter: formatNumberLocaleString, mobileRole: 'pair', numeric: true })),
  { key: 'actual_cost', label: t('accountInsights.stats.actualCost'), formatter: formatMoney, mobileRole: 'corner' },
])
const keyFooter = computed(() => {
  const read = tokenFigure('cache_read_tokens')
  const prompt = tokenFigure('input_tokens') + read + tokenFigure('cache_creation_tokens')
  return t('admin.dashboard.tokenTrend.summary', { rate: prompt > 0 ? `${(read / prompt * 100).toFixed(1)}%` : '—', total: formatUsageCount(tokenSeries.reduce((sum, series) => sum + tokenFigure(series.key), 0)) })
})
/** Read out for keyboard selection: the day and its figures. */
const liveText = computed(() => speaks.value && selectedPoint.value
  ? `${selectedPoint.value.date}: ${t('accountInsights.charts.actual')} ${formatMoney(selectedPoint.value.actual_cost)}, ${tokenSeries.map(series => `${t(`accountInsights.charts.${series.label}`)} ${formatNumberLocaleString(selectedPoint.value![series.key])}`).join(', ')}`
  : '')
function onKeydown(event: KeyboardEvent) {
  if (event.target !== root.value || !labels.value.length) return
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
</script>

<style scoped>
.account-trends, .account-trend-panel { min-width: 0; }
/* Beside a longer list the plot grows with its room, so its axis ends where the list ends. */
.account-trends:has(> .account-room), .account-trends > .account-room { display: grid; }
.account-trends > .account-room .account-trend-canvas { height: 100%; }
/* The dates under the axis and 16px are as high as the foot beside them, so the axis runs on in the wall over that foot. */
@media (min-width: 768px) { .account-trends .account-room-body { padding-bottom: var(--ag-space-05); } }
.account-trend-pick { align-items: center; justify-content: center; margin: 0; font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
/* The frame clips its canvas: Chart.js resizes on the next observer tick, so for a frame after the layout narrows (the
   sidebar now snaps rather than sliding) the old, wider canvas would otherwise widen the page. */
.account-trend-canvas, :deep(.account-token-embedded .ag-token-canvas) { position: relative; height: 240px; min-height: 240px; overflow: clip; }
.account-trend-canvas > canvas, :deep(.account-token-embedded .ag-token-canvas > canvas) { position: absolute; inset: 0; }
</style>
