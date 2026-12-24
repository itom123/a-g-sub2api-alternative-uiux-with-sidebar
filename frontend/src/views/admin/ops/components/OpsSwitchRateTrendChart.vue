<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Chart as ChartJS,
  CategoryScale,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Title,
  Tooltip
} from 'chart.js'
import { Line } from '@/components/charts/runtime'
import type { OpsThroughputTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import { meanOf, useChartKey, useKeyFocus } from '@/components/charts/chartKey'

ChartJS.register(Title, Tooltip, Legend, LineElement, LinearScale, PointElement, CategoryScale, Filler)

interface Props {
  points: OpsThroughputTrendPoint[]
  loading: boolean
  timeRange: string
  fullscreen?: boolean
  /** Nothing could be read: not the same as no requests. */
  failed?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()

const isDarkMode = computed(() => document.documentElement.classList.contains('dark'))
const colors = computed(() => ({
  teal: '#14b8a6',
  tealAlpha: '#14b8a620',
  grid: isDarkMode.value ? '#374151' : '#f3f4f6',
  text: isDarkMode.value ? '#9ca3af' : '#6b7280'
}))

const totalRequests = computed(() => sumNumbers(props.points.map((p) => p.request_count)))
// One series takes no key: its heading says what it is, and carries the range's mean or the hovered time's value.
const key = useChartKey({ followHover: true })
const figureRoot = ref<HTMLElement | null>(null)
const keyFocus = useKeyFocus(figureRoot, () => (chartData.value?.labels ?? []) as string[], key)
const figure = computed(() => {
  const data = chartData.value
  if (!data) return ''
  const value = meanOf(data.datasets[0]!.data as number[], keyFocus.value)
  const when = keyFocus.value === null ? t('chartKey.average') : String(data.labels[keyFocus.value] ?? '')
  return value === null ? '' : `${when} ${value.toFixed(3)}`
})

const chartData = computed(() => {
  if (!props.points.length || totalRequests.value <= 0) return null
  return {
    labels: props.points.map((p) => formatHistoryLabel(p.bucket_start, props.timeRange)),
    datasets: [
      {
        label: t('admin.ops.switchRate'),
        data: props.points.map((p) => {
          const requests = p.request_count ?? 0
          const switches = p.switch_count ?? 0
          if (requests <= 0) return 0
          return switches / requests
        }),
        borderColor: colors.value.teal,
        backgroundColor: colors.value.tealAlpha,
        fill: true,
        tension: 0.35,
        pointRadius: 0,
        pointHitRadius: 10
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
      // The key sits outside the canvas (ChartKey), or in the heading for one series.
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
            const value = typeof context?.parsed?.y === 'number' ? context.parsed.y : 0
            return `${t('admin.ops.switchRate')}: ${value.toFixed(3)}`
          }
        }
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
        ticks: {
          color: c.text,
          font: { size: 10 },
          callback: (value: any) => Number(value).toFixed(3)
        }
      }
    }
  }
})
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-switches">
    <TitleCard :title="t('admin.ops.switchRateTrend')">
      <!-- Its own window, not the page's range. -->
      <template #left><span class="ag-title-word">{{ t('admin.ops.switchWindow') }}</span></template>
      <template #right><span ref="figureRoot" class="ag-title-word" data-testid="switch-rate-figure" :title="t('admin.ops.tooltips.switchRateTrend')">{{ figure }}</span></template>
    </TitleCard>
    <div v-if="state === 'ready' && chartData" class="ag-plot-body"><div class="ag-user-trend-plot">
      <Line :aria-label="t('admin.ops.switchRateTrend')" :data="chartData" :options="options" :plugins="[key.plugin]" />
    </div></div>
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="state === 'loading'" size="md" />
      <EmptyState v-else shape="plot" compact :title="props.failed ? '—' : t('admin.ops.charts.emptyRequest')" />
    </div>
  </section>
</template>
