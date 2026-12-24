<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, Filler, Legend, LineElement, LinearScale, PointElement, Title, Tooltip } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import type { ChartComponentRef } from '@/components/charts/runtime'
import type { OpsThroughputTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, useKeyFocus, type ChartKeySection } from '@/components/charts/chartKey'

ChartJS.register(Title, Tooltip, Legend, LineElement, LinearScale, PointElement, CategoryScale, Filler)

interface Props {
  points: OpsThroughputTrendPoint[]
  loading: boolean
  timeRange: string
  fullscreen?: boolean
  /** Nothing could be read: not the same as nothing happened. */
  failed?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()
const emit = defineEmits<{
  (e: 'openDetails'): void
}>()

const throughputChartRef = ref<ChartComponentRef | null>(null)
watch(
  () => props.timeRange,
  () => {
    setTimeout(() => {
      const chart: any = throughputChartRef.value?.chart
      if (chart && typeof chart.resetZoom === 'function') {
        chart.resetZoom()
      }
    }, 100)
  }
)

const isDarkMode = computed(() => document.documentElement.classList.contains('dark'))
const colors = computed(() => ({
  blue: '#3b82f6',
  blueAlpha: '#3b82f620',
  green: '#10b981',
  greenAlpha: '#10b98120',
  grid: isDarkMode.value ? '#374151' : '#f3f4f6',
  text: isDarkMode.value ? '#9ca3af' : '#6b7280'
}))

const totalRequests = computed(() => sumNumbers(props.points.map((p) => p.request_count)))
const key = useChartKey({ followHover: true })
const keyRoot = ref<HTMLElement | null>(null)
const keyFocus = useKeyFocus(keyRoot, () => (chartData.value?.labels ?? []) as string[], key)
const keySections = computed<ChartKeySection[]>(() => {
  const data = chartData.value
  if (!data) return []
  const focusLabel = keyFocus.value === null ? t('chartKey.average') : String(data.labels[keyFocus.value] ?? '')
  return [{ key: 'throughput', title: t('admin.ops.throughputTrend'), valueLabel: t('chartKey.average'), rows: datasetRows(data.datasets, key, keyFocus.value,
    // TPS is already in thousands (its label says so), so neither figure carries a unit of its own.
    (value) => (value === null ? '—' : value.toFixed(value >= 100 ? 0 : 2)), () => 'mean', () => focusLabel) }]
})

const chartData = computed(() => {
  if (!props.points.length || totalRequests.value <= 0) return null
  return {
    labels: props.points.map((p) => formatHistoryLabel(p.bucket_start, props.timeRange)),
    datasets: [
      {
        label: 'QPS',
        data: props.points.map((p) => p.qps ?? 0),
        borderColor: colors.value.blue,
        backgroundColor: colors.value.blueAlpha,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHitRadius: 10
      },
      {
        label: t('admin.ops.tpsK'),
        data: props.points.map((p) => (p.tps ?? 0) / 1000),
        borderColor: colors.value.green,
        backgroundColor: colors.value.greenAlpha,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHitRadius: 10,
        yAxisID: 'y1'
      }
    ]
  }
})

const state = computed<ChartState>(() => {
  if (chartData.value) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

const options = computed(() => {
  const c = colors.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { intersect: false, mode: 'index' as const },
    plugins: {
      // The key sits outside the canvas (ChartKey under the plot).
      legend: { display: false },
      tooltip: {
        backgroundColor: isDarkMode.value ? '#1f2937' : '#ffffff',
        titleColor: isDarkMode.value ? '#f3f4f6' : '#111827',
        bodyColor: isDarkMode.value ? '#d1d5db' : '#4b5563',
        borderColor: c.grid,
        borderWidth: 1,
        padding: 10,
        displayColors: true,
        callbacks: {
          label: (context: any) => {
            let label = context.dataset.label || ''
            if (label) label += ': '
            if (context.raw !== null) label += context.parsed.y.toFixed(1)
            return label
          }
        }
      },
      // Optional: if chartjs-plugin-zoom is installed, these options will enable zoom/pan.
      zoom: {
        pan: { enabled: true, mode: 'x' as const, modifierKey: 'ctrl' as const },
        zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' as const }
      }
    },
    scales: {
      x: {
        type: 'category' as const,
        grid: { display: false },
        ticks: {
          color: c.text,
          font: { size: 10 },
          maxTicksLimit: 8,
          autoSkip: true,
          autoSkipPadding: 10
        }
      },
      y: {
        type: 'linear' as const,
        display: true,
        position: 'left' as const,
        grid: { color: c.grid, borderDash: [4, 4] },
        ticks: { color: c.text, font: { size: 10 } }
      },
      y1: {
        type: 'linear' as const,
        display: true,
        position: 'right' as const,
        grid: { display: false },
        ticks: { color: c.green, font: { size: 10 } }
      }
    }
  }
})

const canZoom = computed(() => typeof (throughputChartRef.value?.chart as any)?.resetZoom === 'function')

function resetZoom() {
  const chart: any = throughputChartRef.value?.chart
  if (chart && typeof chart.resetZoom === 'function') chart.resetZoom()
}

function downloadChart() {
  const chart: any = throughputChartRef.value?.chart
  if (!chart || typeof chart.toBase64Image !== 'function') return
  const url = chart.toBase64Image('image/png', 1)
  const a = document.createElement('a')
  a.href = url
  a.download = `ops-throughput-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
  a.click()
}
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-throughput">
    <TitleCard :title="t('admin.ops.throughputTrend')" data-testid="throughput-chart-header">
      <template #left>
        <button v-if="!props.fullscreen" type="button" class="btn" aria-haspopup="dialog" :disabled="state !== 'ready'" :title="t('admin.ops.requestDetails.title')" @click="emit('openDetails')">
          {{ t('admin.ops.requestDetails.details') }}
        </button>
      </template>
      <template #right>
        <template v-if="!props.fullscreen">
          <!-- Drawn only where the zoom plugin is installed: without it there is nothing to reset. -->
          <button v-if="canZoom" type="button" class="btn" :disabled="state !== 'ready'" :title="t('admin.ops.charts.resetZoomHint')" @click="resetZoom">
            {{ t('admin.ops.charts.resetZoom') }}
          </button>
          <button type="button" class="btn" :disabled="state !== 'ready'" :title="t('admin.ops.charts.downloadChartHint')" @click="downloadChart">
            {{ t('admin.ops.charts.downloadChart') }}
          </button>
        </template>
      </template>
    </TitleCard>
    <template v-if="state === 'ready' && chartData">
      <div class="ag-plot-body"><div class="ag-user-trend-plot">
        <Line ref="throughputChartRef" :aria-label="t('admin.ops.throughputTrend')" :data="chartData" :options="options" :plugins="[key.plugin]" />
      </div></div>
      <!-- QPS and TPS as the range's average, or the hovered time's. -->
      <div ref="keyRoot" class="ag-plot-key">
        <ChartKey layout="cells" :strap="false" :sections="keySections" :caption="''" toggle @toggle="(index) => key.toggle(Number(index))" />
      </div>
    </template>
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="state === 'loading'" size="md" />
      <EmptyState v-else shape="plot" compact :title="props.failed ? '—' : t('admin.ops.charts.emptyRequest')" />
    </div>
  </section>
</template>
