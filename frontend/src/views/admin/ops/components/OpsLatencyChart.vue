<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, BarElement, CategoryScale, Legend, LinearScale, Tooltip } from 'chart.js'
import { Bar } from '@/components/charts/runtime'
import type { OpsLatencyHistogramResponse } from '@/api/admin/ops'
import type { ChartState } from '../types'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend)

interface Props {
  latencyData: OpsLatencyHistogramResponse | null
  loading: boolean
  /** Nothing could be read: not the same as no requests. */
  failed?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()

const isDarkMode = computed(() => document.documentElement.classList.contains('dark'))
const colors = computed(() => ({
  blue: '#3b82f6',
  grid: isDarkMode.value ? '#374151' : '#f3f4f6',
  text: isDarkMode.value ? '#9ca3af' : '#6b7280'
}))

const hasData = computed(() => (props.latencyData?.total_requests ?? 0) > 0)

const state = computed<ChartState>(() => {
  if (hasData.value) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

/** A bar is named by where it ends: 1000-2000ms is ≤2K, 2000ms+ is >2K. The whole range stays in its tooltip. */
function shortRange(range: string): string {
  const ends = range.match(/\d+/g)?.map(Number)
  if (!ends?.length) return range
  const last = ends[ends.length - 1]!
  return `${ends.length > 1 ? '≤' : '>'}${last >= 1000 ? `${last / 1000}K` : last}`
}

const chartData = computed(() => {
  if (!props.latencyData || !hasData.value) return null
  const c = colors.value
  return {
    labels: props.latencyData.buckets.map((b) => b.range),
    datasets: [
      {
        label: t('admin.ops.requests'),
        data: props.latencyData.buckets.map((b) => b.count),
        backgroundColor: c.blue,
        borderRadius: 4,
        barPercentage: 0.6
      }
    ]
  }
})

const options = computed(() => {
  const c = colors.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: c.text, font: { size: 10 }, maxRotation: 0, autoSkip: false, callback: (_: unknown, index: number) => shortRange(props.latencyData?.buckets[index]?.range ?? '') }
      },
      y: {
        beginAtZero: true,
        grid: { color: c.grid, borderDash: [4, 4] },
        ticks: { color: c.text, font: { size: 10 } }
      }
    }
  }
})
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-histogram">
    <TitleCard :title="`${t('admin.ops.latencyHistogram')} · ms`" />
    <div v-if="state === 'ready' && chartData" class="ag-plot-body ops-histogram"><div>
      <Bar :aria-label="t('admin.ops.latencyHistogram')" :data="chartData" :options="options" />
    </div></div>
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="state === 'loading'" size="md" />
      <EmptyState v-else shape="plot" compact :title="props.failed ? '—' : t('admin.ops.charts.emptyRequest')" />
    </div>
    <p class="ops-foot">{{ t('admin.ops.tooltips.latencyHistogram') }}</p>
  </section>
</template>

<style scoped>
/* The bars fill the room their twin sets: four percentiles, 224px with the air around them. The words of a quiet hour too. */
.ops-histogram { flex: 1; }
.ops-histogram > div { position: relative; flex: 1; min-height: calc(var(--ag-space-13) + var(--ag-space-07)); }
.ag-room-state { min-height: calc(var(--ag-space-13) + var(--ag-space-10)); }
.ops-histogram canvas { position: absolute; inset: 0; }
:root body .ops-foot:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 0 var(--ag-space-05); border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
</style>
