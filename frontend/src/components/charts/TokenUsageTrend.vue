<template>
  <!-- The plot and its key are halves, so a time stands at the same x in every time chart above or below it. The key reads
       the range, or the hour under the pointer; the inspector at the pointer adds only what that hour cost. -->
  <section v-if="!embedded && !comparison" class="card ag-plot-room ag-token-trend" :aria-busy="loading">
    <TitleCard :title="t('admin.dashboard.tokenUsageTrend')">
      <template #left><slot name="left" /></template>
      <template #right><slot name="right" /></template>
    </TitleCard>
    <div v-if="loading && !trendData.length" class="ag-room-state token-trend-state"><LoadingSpinner /></div>
    <div v-else-if="!chartData" class="ag-room-state token-trend-state"><EmptyState shape="plot" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
    <div v-else class="ag-rooms" data-stack style="--ag-rooms: 2">
      <div class="ag-plot-body"><div ref="plotRoot" class="ag-user-trend-plot"><Line :aria-label="t('admin.dashboard.tokenUsageTrend')" :data="chartData" :options="lineOptions" :plugins="[key.plugin]" :update-mode="updateMode" /></div></div>
      <div class="ag-plot-key" data-testid="dashboard-token-trend-list">
        <ChartKey :sections="keySections" :caption="keyCaption" caption-testid="token-trend-focus" :footer="keyFooter" toggle @toggle="toggleKey" />
      </div>
    </div>
  </section>
  <div v-else class="min-w-0" :class="{ 'account-token-embedded': embedded }">
    <div v-if="loading" class="ag-token-canvas flex items-center justify-center"><LoadingSpinner /></div>
    <div v-else-if="trendData.length > 0 && chartData" class="ag-token-canvas">
      <Line :aria-label="t('admin.dashboard.tokenUsageTrend')" :data="chartData" :options="lineOptions" :plugins="comparison ? [...comparison.plugins, key.plugin] : [key.plugin]" :update-mode="updateMode" />
    </div>
    <div v-else class="ag-token-canvas"><EmptyState shape="plot" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import ChartKey from './ChartKey.vue'
import { shareText, useChartKey, type ChartKeySection } from './chartKey'
import { pairedLines } from './inspector'
import { cnyNumber } from '@/utils/currency'

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onTimeGroupLabel } from '@/utils/chartTheme'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  type Scale,
  type Plugin
} from 'chart.js'
import { Line } from '@/components/charts/runtime'
import TitleCard from '@/components/common/TitleCard.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { TrendDataPoint } from '@/types'
import { comparisonDashes, comparisonScales, type TrendComparisonLayout } from './trendComparison'
import { useAgChartPalette } from '@/composables/useAgChartPalette'
import { useLiveChartMotion } from '@/composables/useLiveChartMotion'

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
  trendData: TrendDataPoint[]
  labels?: string[]
  loading?: boolean
  embedded?: boolean
  hideYAxisTitle?: boolean
  /** The page shows the range's total above; the key's foot then says it only for a single hour. */
  totalAbove?: boolean
  comparison?: { layout: TrendComparisonLayout; plugins: Plugin<'line'>[] }
}>()

const TOKEN_SERIES = [
  { key: 'input_tokens', name: 'admin.dashboard.tokenTrend.input' },
  { key: 'output_tokens', name: 'admin.dashboard.tokenTrend.output' },
  { key: 'cache_creation_tokens', name: 'admin.dashboard.tokenTrend.cacheCreation' },
  { key: 'cache_read_tokens', name: 'admin.dashboard.tokenTrend.cacheRead' },
] as const
// A refresh moves the lines to their new values instead of redrawing them (owner, 6 December).
const { updateMode, animation } = useLiveChartMotion(() => props.trendData)
const chartLabels = computed(() => props.labels?.length ? props.labels : props.trendData.map((d) => d.date))
const focusLabel = ref<string | null>(null)
const focusIndex = computed(() => focusLabel.value === null ? -1 : chartLabels.value.indexOf(focusLabel.value))
const focusPoints = computed(() => focusIndex.value >= 0 && props.trendData[focusIndex.value] ? [props.trendData[focusIndex.value]!] : props.trendData)
const sumOf = (key: (typeof TOKEN_SERIES)[number]['key']) => focusPoints.value.reduce((sum, point) => sum + (Number.isFinite(Number(point[key])) ? Number(point[key]) : 0), 0)
const tokenTotal = computed(() => TOKEN_SERIES.reduce((sum, series) => sum + sumOf(series.key), 0))
// Same order, inks and dashes as the lines (the chart theme draws series 1–4 with these dashes).
const tokenRows = computed(() => TOKEN_SERIES.map((series, index) => {
  const value = sumOf(series.key)
  return { key: series.key, name: t(series.name), value, share: shareText(value, tokenTotal.value), colour: `var(--ag-series-${index + 1})`, dash: comparisonDashes[index] }
}))
const hitRate = computed(() => {
  const prompt = sumOf('input_tokens') + sumOf('cache_read_tokens') + sumOf('cache_creation_tokens')
  return prompt > 0 ? `${(sumOf('cache_read_tokens') / prompt * 100).toFixed(1)}%` : '—'
})
const axisLabel = (label: string) => label.replace(/^\d{4}-/, '')

// Follow the bucket hovered in any chart of the same time group, so the list reads with the lines; a chart outside a
// group follows its own pointer (the key link).
const plotRoot = ref<HTMLElement | null>(null)
let stopFollowing: (() => void) | null = null
watch(plotRoot, (element) => {
  stopFollowing?.(); stopFollowing = null
  const group = element?.closest<HTMLElement>('[data-ag-time-group]')?.dataset.agTimeGroup
  if (group) stopFollowing = onTimeGroupLabel(group, (label) => { focusLabel.value = label })
})
onBeforeUnmount(() => stopFollowing?.())

// The key reads what the chart drew (the theme's inks and dashes), and switches series off without redrawing the rest.
const key = useChartKey({ followHover: true })
watch(() => key.focus.value, (index) => { if (!stopFollowing) focusLabel.value = index === null ? null : chartLabels.value[index] ?? null })
const keyCaption = computed(() => (focusIndex.value >= 0 ? axisLabel(chartLabels.value[focusIndex.value] || '') : t('admin.dashboard.tokenTrend.range')))
const keySections = computed<ChartKeySection[]>(() => [{
  key: 'tokens',
  title: t('admin.dashboard.tokenTrend.listLabel'),
  valueLabel: t('admin.dashboard.tokens'),
  shareLabel: t('admin.dashboard.userTrend.share'),
  rows: tokenRows.value.map((row, index) => ({
    key: row.key,
    label: row.name,
    value: formatTokens(row.value),
    share: key.hidden.value.has(index) ? '—' : row.share,
    colour: key.styles.value[index]?.colour || row.colour,
    dash: key.styles.value[index]?.dash ?? (row.dash ? row.dash.split(' ').map(Number) : []),
    hidden: key.hidden.value.has(index),
  })),
}])
const keyFooter = computed(() => props.totalAbove && focusIndex.value < 0
  ? `${t('usage.cacheHitRate')} ${hitRate.value}`
  : t('admin.dashboard.tokenTrend.summary', { rate: hitRate.value, total: formatTokens(tokenTotal.value) }))
function toggleKey(series: string) {
  const index = TOKEN_SERIES.findIndex((entry) => entry.key === series)
  if (index >= 0) key.toggle(index)
}

// Series take the zone inks in fixed order; dash patterns stay as the second channel.
const chartPalette = useAgChartPalette()
const chartColors = computed(() => ({
  text: chartPalette.value.ink,
  grid: chartPalette.value.grid,
  input: chartPalette.value.series[0],
  output: chartPalette.value.series[1],
  cacheCreation: chartPalette.value.series[2],
  cacheRead: chartPalette.value.series[3]
}))

function tokenValue(value: number): number | null {
  return props.comparison && (value == null || !Number.isFinite(value)) ? null : value
}

const chartData = computed(() => {
  if (!props.trendData?.length) return null

  const labels = props.labels?.length ? props.labels : props.trendData.map((d) => d.date)

  return {
    labels,
    datasets: [
      {
        label: 'Input',
        data: props.trendData.map((d) => tokenValue(d.input_tokens)),
        yAxisID: 'y',
        borderColor: chartColors.value.input,
        backgroundColor: chartPalette.value.surface,
        fill: false,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 3,
        spanGaps: !props.comparison
      },
      {
        label: 'Output',
        borderDash: [8, 4],
        data: props.trendData.map((d) => tokenValue(d.output_tokens)),
        yAxisID: 'y',
        borderColor: chartColors.value.output,
        backgroundColor: chartPalette.value.surface,
        fill: false,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 3,
        spanGaps: !props.comparison
      },
      {
        label: 'Cache Creation',
        borderDash: [2, 4],
        data: props.trendData.map((d) => tokenValue(d.cache_creation_tokens)),
        yAxisID: 'y',
        borderColor: chartColors.value.cacheCreation,
        backgroundColor: chartPalette.value.surface,
        fill: false,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 3,
        spanGaps: !props.comparison
      },
      {
        label: 'Cache Read',
        borderDash: [12, 4, 2, 4],
        data: props.trendData.map((d) => tokenValue(d.cache_read_tokens)),
        yAxisID: 'y',
        borderColor: chartColors.value.cacheRead,
        backgroundColor: chartPalette.value.surface,
        fill: false,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 3,
        spanGaps: !props.comparison
      }
    ]
  }
})

const lineOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: animation(),
  ...(props.comparison ? { layout: { padding: { top: 8, right: 56, bottom: 0, left: 0 } } } : {}),
  interaction: {
    intersect: false,
    mode: 'index' as const
  },
  plugins: {
    legend: {
      // Keys live outside the canvas (ChartKey): beside the plot, above it, or on the comparison's page.
      display: false,
      position: 'top' as const,
      labels: {
        color: chartColors.value.text,
        usePointStyle: true,
        pointStyle: 'line',
        pointStyleWidth: 64,
        padding: 15,
        font: {
          size: 11
        }
      }
    },
    tooltip: {
      // The key beside the plot already reads this hour's tokens, so one line carries what they cost. Under a finger that
      // line stands with the time (utils/chartTouch.ts).
      agBeside: !props.comparison,
      filter: (_: unknown, index: number) => index === 0,
      callbacks: {
        label: (item: { dataIndex: number }) => costLines(item.dataIndex)[0],
        labelColor: () => ({ borderColor: '', backgroundColor: '' }),
        footer: (items: Array<{ dataIndex: number }>) => costLines(items[0]?.dataIndex)[1],
      },
    },
  },
  scales: props.comparison ? comparisonScales(props.comparison.layout, formatTokens) : {
    x: {
      // One time alone stands in the middle of the plot, not on its wall.
      offset: chartLabels.value.length === 1,
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        color: chartColors.value.text,
        maxRotation: 0,
        maxTicksLimit: 8,
        callback(this: Scale, value: string | number) {
          return this.getLabelForValue(Number(value)).replace(/^\d{4}-/, '')
        },
        font: {
          size: 10
        }
      }
    },
    y: {
      position: 'left' as const,
      beginAtZero: true,
      title: {
        display: !props.hideYAxisTitle,
        text: t('admin.dashboard.tokens'),
        color: chartColors.value.text,
        font: {
          size: 10,
          weight: 'bold' as const
        }
      },
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        color: chartColors.value.text,
        font: {
          size: 10
        },
        callback: (value: string | number) => formatTokens(Number(value))
      }
    }
  }
}))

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

/** What the inspected time cost: the bill, and under it the standard price. */
function costLines(index: number | undefined): string[] {
  const point = index === undefined ? undefined : props.trendData[index]
  if (!point) return ['', '']
  return pairedLines([
    [t('admin.dashboard.actual'), `¥${cnyNumber(point.actual_cost, 4)}`],
    [t('admin.dashboard.standard'), `¥${cnyNumber(point.cost, 4)}`],
  ])
}
</script>

<style scoped>
/* The states keep the plot's own height, so the rooms below never move. */
.token-trend-state { min-height: 368px; }
</style>
