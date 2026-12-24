<template>
  <div>
    <ChartKey v-if="data.length" :sections="sections" layout="cells" :caption="caption" toggle @toggle="index => key.toggle(Number(index))" />
    <div class="analytics-trend">
      <Line :aria-label="label" v-if="data.length" :data="chartData" :options="options" :plugins="[key.plugin]" />
      <EmptyState v-else shape="plot" compact :title="empty" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import type { DailyPaymentStats } from '@/types/payment'
import { paymentMoney } from './paymentMetrics'
import EmptyState from '@/components/common/EmptyState.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, type ChartKeySection } from '@/components/charts/chartKey'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend)
const props = defineProps<{
  data: DailyPaymentStats[]; counts?: Record<string, Record<string, number>>; currency: string
  label: string; revenueLabel: string; ordersLabel: string; totalLabel: string; empty: string; locale: string
}>()
const chartData = computed(() => ({
  labels: props.data.map(day => day.date.slice(5)),
  datasets: [
    { label: `${props.revenueLabel} · ${props.currency}`, data: props.data.map(day => day.amount[props.currency] ?? 0),
      borderColor: '#e84a5f', backgroundColor: '#e84a5f', borderWidth: 2, pointRadius: 0, pointHitRadius: 15, tension: .15, yAxisID: 'revenue' },
    ...(props.counts ? [{ label: props.ordersLabel, data: props.data.map(day => props.counts?.[day.date]?.[props.currency] ?? 0),
      borderColor: '#6a4c93', backgroundColor: '#6a4c93', borderDash: [5, 4], borderWidth: 2, pointRadius: 0, pointHitRadius: 15, yAxisID: 'orders' }] : []),
  ],
}))
const key = useChartKey({ followHover: true })
const caption = computed(() => key.focus.value === null ? props.totalLabel : props.data[key.focus.value]?.date || '')
const sections = computed<ChartKeySection[]>(() => [{ key: 'payments', title: props.label, valueLabel: props.totalLabel,
  rows: datasetRows(chartData.value.datasets, key, key.focus.value, (value, index) => value === null ? '—' : index === 0
    ? paymentMoney(value, props.currency, props.locale) : new Intl.NumberFormat(props.locale).format(value)),
}])
const options = computed(() => ({
  responsive: true, maintainAspectRatio: false, interaction: { mode: 'index' as const, intersect: false },
  scales: {
    x: { grid: { display: false }, ticks: { maxTicksLimit: 7, maxRotation: 0 } },
    revenue: { type: 'linear' as const, position: 'left' as const, beginAtZero: true, title: { display: true, text: props.currency } },
    orders: { type: 'linear' as const, position: 'right' as const, beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { precision: 0 }, title: { display: true, text: props.ordersLabel } },
  },
  plugins: { legend: { display: false }, tooltip: { callbacks: {
    label: (context: { datasetIndex: number; parsed: { y: number | null } }) => context.datasetIndex === 0
      ? paymentMoney(context.parsed.y ?? 0, props.currency, props.locale)
      : `${props.ordersLabel}: ${context.parsed.y ?? 0}`,
  } } },
}))
</script>

<style scoped>
/* As high as every other plot. */
.analytics-trend { height: calc(var(--ag-space-13) * 2); min-width: 0; }
</style>
