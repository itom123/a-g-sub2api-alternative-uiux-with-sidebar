<template>
  <!-- Errors, cache and first token over the range. The key's three rooms read the range's average, or the time under the
       pointer; the wheel narrows the range, and only then is there a way back to the whole of it. -->
  <section class="ag-plot-room monitor-trend" :aria-busy="loading">
    <TitleCard :title="t('channelMonitorV2.chart.title')">
      <template #left><span v-if="coverage" class="ag-title-word">{{ bucketLabel }}</span><span v-else-if="loading" class="ag-title-word" aria-hidden="true"><span class="ag-waiting" /></span></template>
      <template #right><button v-if="zoomed" type="button" class="btn btn-secondary" @click="resetChartZoom">{{ t('channelMonitorV2.chart.resetZoom') }}</button></template>
    </TitleCard>
    <!-- On its way: the plot's own lines, pale, in the height the drawing will take. -->
    <div v-if="loading" class="ag-room-state monitor-trend-state monitor-trend-waiting" role="status"><span class="sr-only">{{ t('common.loading') }}</span><span v-for="line in 4" :key="line" class="ag-waiting" aria-hidden="true" /></div>
    <template v-else-if="chartData">
      <!-- One key (ChartKey, §26) for the error and cache rates and first-token time: the range's average or the hovered
           time's, in each line's drawn ink and dash. It replaces the coloured dots and the canvas legend (two keys). -->
      <div class="ag-plot-key"><ChartKey ref="keyRoot" class="ag-monitor-key" layout="cells" :sections="keySections" :caption="keyCaption" toggle @toggle="(index) => key.toggle(Number(index))" /></div>
      <div class="ag-plot-body">
        <div ref="chartRef" class="ag-user-trend-plot" @wheel="onChartWheel">
          <Line :aria-label="t('channelMonitorV2.chart.title')" :data="chartData" :options="chartOptions" :plugins="[key.plugin]" />
        </div>
      </div>
    </template>
    <div v-else class="ag-room-state monitor-trend-state"><EmptyState shape="plot" compact :title="t('channelMonitorV2.chart.emptyTitle')" /></div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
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
  type CartesianScaleOptions,
} from 'chart.js'
import { Line } from '@/components/charts/runtime'
import EmptyState from '@/components/common/EmptyState.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, useKeyFocus, type ChartKeySection } from '@/components/charts/chartKey'
import type { MonitorCoverage, MonitorMetric, MonitorHealth } from '@/api/channelMonitorV2'
import { hasMonitorObservation, formatMonitorMs, formatMonitorPercent } from '@/features/channel-monitor-v2/monitorFormat'
import {
  applyWheelZoom,
  clientXRatio,
  isZoomed,
  resetZoom,
  sliceByZoom,
  type ZoomState,
} from '@/features/channel-monitor-v2/monitorZoom'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler)
ChartJS.defaults.font.family = (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('--ag-font').trim()) || "'JetBrains Mono', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', monospace"
const { t, locale } = useI18n()

const props = defineProps<{
  trend: Array<{ bucket_start: string; metrics: MonitorMetric; health: MonitorHealth }>
  coverage: MonitorCoverage | null
  loading?: boolean
}>()

const chartRef = ref<HTMLElement | null>(null)
const zoom = ref<ZoomState>(resetZoom())
const zoomed = computed(() => isZoomed(zoom.value))


const bucketLabel = computed(() => {
  const seconds = props.coverage?.bucket_seconds || 60
  const minutes = seconds / 60
  if (minutes < 60) return t('channelMonitorV2.bucket.minutes', { count: minutes })
  const hours = minutes / 60
  if (hours < 24) return t('channelMonitorV2.bucket.hours', { count: hours })
  return t('channelMonitorV2.bucket.days', { count: hours / 24 })
})

const chartData = computed(() => {
  const points = visibleTrend.value
  if (!points.length) return null
  // Keep local time, with the stable shape understood by AG's compact-axis
  // helper. Locale punctuation / AM-PM previously became truncated names.
  const timeFormat = new Intl.DateTimeFormat(locale.value || undefined, {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const labels = points.map((point) => {
    const parts = Object.fromEntries(timeFormat.formatToParts(new Date(point.bucket_start)).map(part => [part.type, part.value]))
    return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
  })
  const errorRates = smoothTrend(points.map((p) => hasMonitorObservation(p.metrics, p.health) ? (p.metrics.error_rate || 0) * 100 : null))
  const cacheRates = smoothTrend(points.map((p) => hasMonitorObservation(p.metrics, p.health) ? (p.metrics.cache_rate || 0) * 100 : null))
  const ttftP50 = smoothTrend(points.map((p) => p.metrics.ttft?.p50_ms ?? null))
  return {
    labels,
    datasets: [
      {
        label: t('channelMonitorV2.chart.errorDataset'),
        data: errorRates,
        borderColor: '#000000',
        backgroundColor: '#ffffff',
        yAxisID: 'yPct',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 2,
      },
      {
        label: t('channelMonitorV2.chart.cacheDataset'),
        borderDash: [8, 4],
        data: cacheRates,
        borderColor: '#000000',
        backgroundColor: '#ffffff',
        yAxisID: 'yPct',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 2,
      },
      {
        label: t('channelMonitorV2.chart.ttftDataset'),
        borderDash: [2, 4],
        data: ttftP50,
        borderColor: '#000000',
        backgroundColor: '#ffffff',
        yAxisID: 'yTtft',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 2,
        spanGaps: true,
      },
    ],
  }
})

/** Window the series by zoom state around the cursor — not always the last N points. */
const visibleTrend = computed(() => sliceByZoom(props.trend || [], zoom.value))

function onChartWheel(event: WheelEvent) {
  // Plain vertical wheel zooms X (narrower time range); shift/horizontal pans.
  event.preventDefault()
  const ratio = clientXRatio(event.clientX, chartRef.value)
  zoom.value = applyWheelZoom(zoom.value, event, ratio)
}

function resetChartZoom() {
  zoom.value = resetZoom()
}

watch(() => props.trend, () => {
  zoom.value = resetZoom()
})

function smoothTrend(values: Array<number | null>): Array<number | null> {
  if (values.length <= 2) return values
  return values.map((value, index) => {
    if (value == null) return null
    const neighbors = values.slice(Math.max(0, index - 1), Math.min(values.length, index + 2))
      .filter((item): item is number => item != null)
    if (!neighbors.length) return value
    return neighbors.reduce((sum, item) => sum + item, 0) / neighbors.length
  })
}

const key = useChartKey({ followHover: true })
const keyRoot = ref<{ $el?: HTMLElement } | null>(null)
const keyFocus = useKeyFocus(computed(() => keyRoot.value?.$el ?? null), () => (chartData.value?.labels ?? []) as string[], key)
const keyCaption = computed(() => (keyFocus.value === null ? t('chartKey.average') : String(chartData.value?.labels[keyFocus.value] ?? '')))
const keySections = computed<ChartKeySection[]>(() => {
  const data = chartData.value
  if (!data) return []
  return [{ key: 'monitor', title: t('channelMonitorV2.chart.title'), valueLabel: t('chartKey.average'), rows: datasetRows(data.datasets, key, keyFocus.value,
    (value, index) => (value === null ? '—' : index === 2 ? formatMonitorMs(value) : formatMonitorPercent(value / 100)), () => 'mean') }]
})

/** The top of the first-token line. With the line switched off its axis would otherwise fall back to "1ms, 1ms, 0ms". */
const ttftTop = computed(() => Math.max(0, ...(chartData.value?.datasets[2]!.data ?? []).map((value) => value ?? 0)) || undefined)

const chartOptions = computed(() => {
  const text = '#000000'
  const grid = '#000000'
  const tooltipBg = '#ffffff'
  const tooltipTitle = '#000000'
  const tooltipBody = '#000000'
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      // The key sits outside the canvas (ChartKey above the plot).
      legend: { display: false },
      tooltip: {
        backgroundColor: tooltipBg,
        titleColor: tooltipTitle,
        bodyColor: tooltipBody,
        borderColor: grid,
        borderWidth: 1,
        padding: 10,
        displayColors: true,
        callbacks: {
          label(ctx: { dataset: { label?: string }; parsed: { y: number | null } }) {
            const label = ctx.dataset.label || ''
            const y = ctx.parsed.y
            if (y == null) return `${label}: -`
            if (label === t('channelMonitorV2.chart.errorDataset') || label === t('channelMonitorV2.chart.cacheDataset')) {
              return `${label}: ${formatMonitorPercent(y / 100)}`
            }
            return `${label}: ${formatMonitorMs(y)}`
          },
        },
      },
    },
    scales: {
      x: {
        ticks: { color: text, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, autoSkipPadding: 10, font: { size: 10 } },
        afterBuildTicks(axis: Scale) {
          // Two value axes leave less plot width than the card. Keep breathing
          // room between the existing compact time labels on small canvases.
          (axis.options as CartesianScaleOptions).ticks.maxTicksLimit = axis.chart.width < 360 ? 2 : axis.chart.width < 640 ? 3 : axis.chart.width < 900 ? 5 : 8
        },
        grid: { display: false },
      },
      yPct: {
        type: 'linear' as const,
        position: 'left' as const,
        min: 0,
        suggestedMax: 100,
        ticks: {
          color: text,
          font: { size: 10 },
          callback: (v: string | number) => `${v}%`,
        },
        grid: { color: grid, borderDash: [4, 4] },
        title: { display: true, text: t('channelMonitorV2.chart.percentAxis'), color: text, font: { size: 11 } },
      },
      yTtft: {
        type: 'linear' as const,
        position: 'right' as const,
        min: 0,
        suggestedMax: ttftTop.value,
        ticks: {
          color: '#000000',
          font: { size: 10 },
          callback: (v: string | number) => formatMonitorMs(Number(v)),
        },
        grid: { display: false },
        title: { display: true, text: t('channelMonitorV2.metrics.ttftP50'), color: '#000000', font: { size: 11 } },
      },
    },
  }
})
</script>

<style scoped>
/* The room keeps its height whether it waits, is empty or is drawn: the key's 102px and the plot's 352. */
.monitor-trend-state { min-height: 454px; }
/* On a phone the title's second line comes with the figures; the wait holds its 12px. */
@media (max-width: 767px) { .monitor-trend-state { min-height: 374px; } .monitor-trend-waiting { min-height: 386px; } }
.monitor-trend-waiting { flex-direction: column; gap: var(--ag-space-11); --ag-wait: 80%; }
.ag-title-word > .ag-waiting { width: var(--ag-size-2xl); margin-inline: 0; }
:root body .monitor-trend .ag-monitor-key:not(#ag) { margin: 0; }
:root body .monitor-trend .ag-plot-key:not(#ag) { border-bottom: 1px solid var(--ag-wall) !important; }
</style>
