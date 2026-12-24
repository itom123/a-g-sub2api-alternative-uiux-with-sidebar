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
import type { OpsErrorTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, useKeyFocus, type ChartKeySection } from '@/components/charts/chartKey'

ChartJS.register(Title, Tooltip, Legend, LineElement, LinearScale, PointElement, CategoryScale, Filler)

interface Props {
  points: OpsErrorTrendPoint[]
  loading: boolean
  timeRange: string
  fullscreen?: boolean
  /** Nothing could be read: not the same as nothing went wrong. */
  failed?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'openRequestErrors'): void
  (e: 'openUpstreamErrors'): void
}>()
const { t } = useI18n()

const isDarkMode = computed(() => document.documentElement.classList.contains('dark'))
const colors = computed(() => ({
  red: '#ef4444',
  redAlpha: '#ef444420',
  purple: '#8b5cf6',
  purpleAlpha: '#8b5cf620',
  gray: '#9ca3af',
  grid: isDarkMode.value ? '#374151' : '#f3f4f6',
  text: isDarkMode.value ? '#9ca3af' : '#6b7280'
}))

const totalRequestErrors = computed(() => sumNumbers(props.points.map((p) => p.error_count_sla ?? 0)))

const totalUpstreamErrors = computed(() =>
  sumNumbers(
    props.points.map((p) => (p.upstream_error_count_excl_429_529 ?? 0) + (p.upstream_429_count ?? 0) + (p.upstream_529_count ?? 0))
  )
)

const totalDisplayed = computed(() =>
  sumNumbers(props.points.map((p) => (p.error_count_sla ?? 0) + (p.upstream_error_count_excl_429_529 ?? 0) + (p.business_limited_count ?? 0)))
)

const hasRequestErrors = computed(() => totalRequestErrors.value > 0)
const key = useChartKey({ followHover: true })
const keyRoot = ref<HTMLElement | null>(null)
const keyFocus = useKeyFocus(keyRoot, () => (chartData.value?.labels ?? []) as string[], key)
// Error counts: the range's totals, or the hovered time's.
const keySections = computed<ChartKeySection[]>(() => {
  const data = chartData.value
  if (!data) return []
  const focusLabel = keyFocus.value === null ? t('chartKey.total') : String(data.labels[keyFocus.value] ?? '')
  return [{ key: 'errors', title: t('admin.ops.errorTrend'), valueLabel: t('chartKey.total'), rows: datasetRows(data.datasets, key, keyFocus.value, (value) => (value === null ? '—' : Math.round(value).toLocaleString()), () => 'sum', () => focusLabel) }]
})
const hasUpstreamErrors = computed(() => totalUpstreamErrors.value > 0)

const chartData = computed(() => {
  if (!props.points.length || totalDisplayed.value <= 0) return null
  return {
    labels: props.points.map((p) => formatHistoryLabel(p.bucket_start, props.timeRange)),
    datasets: [
      {
        label: t('admin.ops.requestErrors'),
        data: props.points.map((p) => p.error_count_sla ?? 0),
        borderColor: colors.value.red,
        backgroundColor: colors.value.redAlpha,
        fill: true,
        tension: 0.35,
        pointRadius: 0,
        pointHitRadius: 10
      },
      {
        label: t('admin.ops.upstreamErrors'),
        data: props.points.map((p) => p.upstream_error_count_excl_429_529 ?? 0),
        borderColor: colors.value.purple,
        backgroundColor: colors.value.purpleAlpha,
        fill: true,
        tension: 0.35,
        pointRadius: 0,
        pointHitRadius: 10
      },
      {
        label: t('admin.ops.businessLimited'),
        data: props.points.map((p) => p.business_limited_count ?? 0),
        borderColor: colors.value.gray,
        backgroundColor: 'transparent',
        borderDash: [6, 6],
        fill: false,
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
        displayColors: true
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
        ticks: { color: c.text, font: { size: 10 }, precision: 0 }
      }
    }
  }
})
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-error-trend">
    <!-- Each side opens the list of its own kind of error. -->
    <TitleCard :title="t('admin.ops.errorTrend')">
      <template #left>
        <button v-if="!props.fullscreen" type="button" class="btn whitespace-nowrap" aria-haspopup="dialog" :disabled="!hasRequestErrors" :aria-label="t('admin.ops.errorDetails.requestErrors')" @click="emit('openRequestErrors')">
          {{ t('admin.ops.errorDetails.requestShort') }}
        </button>
      </template>
      <template #right>
        <button v-if="!props.fullscreen" type="button" class="btn whitespace-nowrap" aria-haspopup="dialog" :disabled="!hasUpstreamErrors" :aria-label="t('admin.ops.errorDetails.upstreamErrors')" @click="emit('openUpstreamErrors')">
          {{ t('admin.ops.errorDetails.upstreamShort') }}
        </button>
      </template>
    </TitleCard>
    <template v-if="state === 'ready' && chartData">
      <div class="ag-plot-body"><div class="ag-user-trend-plot">
        <Line :aria-label="t('admin.ops.errorTrend')" :data="chartData" :options="options" :plugins="[key.plugin]" />
      </div></div>
      <div ref="keyRoot" class="ag-plot-key" :title="t('admin.ops.tooltips.errorTrend')">
        <ChartKey layout="cells" :strap="false" :sections="keySections" :caption="''" toggle @toggle="(index) => key.toggle(Number(index))" />
      </div>
    </template>
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="state === 'loading'" size="md" />
      <EmptyState v-else shape="plot" compact :title="props.failed ? '—' : t('admin.ops.charts.emptyError')" />
    </div>
  </section>
</template>
