<template>
  <div class="card p-4">
    <h3 class="mb-4 text-sm font-semibold text-gray-900 dark:text-white">
      {{ t('payment.admin.dailyRevenue') }}
    </h3>
    <div class="ag-revenue-body">
      <div v-if="loading" class="flex h-full items-center justify-center">
        <LoadingSpinner size="md" />
      </div>
      <template v-else-if="chartData">
        <!-- The key: each currency's revenue and the orders, for the range or the hovered day (ChartKey, §26). -->
        <ChartKey ref="keyRoot" class="ag-revenue-key" layout="cells" :sections="keySections" :caption="keyCaption" toggle @toggle="(index) => key.toggle(Number(index))" />
        <div class="ag-revenue-plot"><Line :aria-label="t('payment.admin.dailyRevenue')" :data="chartData" :options="chartOptions" :plugins="[key.plugin]" /></div>
      </template>
      <EmptyState v-else shape="plot" :title="t('payment.admin.noData')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line } from '@/components/charts/runtime'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import { datasetRows, useChartKey, useKeyFocus, type ChartKeySection } from '@/components/charts/chartKey'
import type { DailyPaymentStats } from '@/types/payment'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)

const { t } = useI18n()

const props = defineProps<{
  data: DailyPaymentStats[]
  loading?: boolean
}>()

const colors = [
  ['rgb(59, 130, 246)', 'rgba(59, 130, 246, 0.1)'],
  ['rgb(168, 85, 247)', 'rgba(168, 85, 247, 0.1)'],
  ['rgb(245, 158, 11)', 'rgba(245, 158, 11, 0.1)'],
  ['rgb(239, 68, 68)', 'rgba(239, 68, 68, 0.1)'],
]

const currencies = computed(() => [...new Set((props.data || []).flatMap(day => Object.keys(day.amount)))].sort())
// Axes carry no titles (utils/chartTheme.ts), so with one currency the revenue ticks wear its symbol and the order-count
// axis reads as the plain numbers beside it.
const currencySymbols: Record<string, string> = { CNY: '¥', USD: '$' }
function revenueTick(value: string | number): string {
  const symbol = currencies.value.length === 1 ? currencySymbols[currencies.value[0]!] || '' : ''
  return `${symbol}${Number(value).toLocaleString()}`
}

const chartData = computed(() => {
  if (!props.data || props.data.length === 0) return null
  return {
    labels: props.data.map(d => d.date),
    datasets: [
      ...currencies.value.map((currency, index) => {
        const [borderColor, backgroundColor] = colors[index % colors.length]
        return {
          label: `${currency} ${t('payment.admin.revenue')}`,
          data: props.data.map(day => day.amount[currency] || 0),
          borderColor,
          backgroundColor,
          fill: true,
          tension: 0.3,
          pointRadius: 3,
          pointHoverRadius: 5,
        }
      }),
      {
        label: t('payment.admin.orderCount'),
        data: props.data.map(d => d.count),
        borderColor: 'rgb(16, 185, 129)',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        fill: false,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 5,
        yAxisID: 'y1',
      }
    ]
  }
})

const key = useChartKey({ followHover: true })
const keyRoot = ref<{ $el?: HTMLElement } | null>(null)
const keyFocus = useKeyFocus(computed(() => keyRoot.value?.$el ?? null), () => (chartData.value?.labels ?? []) as string[], key)
const keyCaption = computed(() => (keyFocus.value === null ? t('chartKey.rangeTotal') : String(chartData.value?.labels[keyFocus.value] ?? '')))
const keySections = computed<ChartKeySection[]>(() => {
  const data = chartData.value
  if (!data) return []
  const orders = data.datasets.length - 1
  return [{ key: 'revenue', title: t('payment.admin.dailyRevenue'), valueLabel: t('chartKey.total'), rows: datasetRows(data.datasets, key, keyFocus.value, (value, index) => {
    if (value === null) return '—'
    if (index === orders) return Math.round(value).toLocaleString()
    const symbol = currencySymbols[currencies.value[index] ?? ''] || ''
    return `${symbol}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  }) }]
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index' as const, intersect: false },
  scales: {
    y: {
      type: 'linear' as const,
      display: true,
      position: 'left' as const,
      title: { display: true, text: t('payment.admin.revenue') },
      ticks: { callback: revenueTick },
    },
    y1: {
      type: 'linear' as const,
      display: true,
      position: 'right' as const,
      title: { display: true, text: t('payment.admin.orderCount') },
      grid: { drawOnChartArea: false },
    }
  },
  plugins: {
    // The key sits outside the canvas (ChartKey above the plot).
    legend: { display: false },
  }
}
</script>
