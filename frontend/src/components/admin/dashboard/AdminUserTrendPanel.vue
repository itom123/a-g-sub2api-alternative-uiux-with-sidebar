<template>
  <section class="card ag-user-trend" data-testid="dashboard-user-trend" :aria-busy="loading || refreshing">
    <header class="ag-chart-head">
      <div class="ag-chart-head-copy">
        <h3 class="ag-chart-title">{{ t('admin.dashboard.recentUsage') }}</h3>
        <p class="ag-chart-hint">{{ t('admin.dashboard.userTrend.hint', { limit }) }}</p>
      </div>
      <div class="ag-segmented" role="group" :aria-label="t('admin.dashboard.userTrend.metric')">
        <button
          v-for="option in METRICS"
          :key="option"
          type="button"
          :aria-pressed="metric === option"
          @click="emit('update:metric', option)"
        >
          {{ metricLabel(option) }}
        </button>
      </div>
    </header>

    <div v-if="loading && !series.length" class="ag-user-trend-state"><LoadingSpinner size="md" /></div>
    <div v-else-if="!series.length" class="ag-user-trend-state"><EmptyState shape="plot" :title="t('admin.dashboard.noDataAvailable')" /></div>
    <div v-else class="ag-golden-split ag-user-trend-body">
      <div class="ag-user-trend-plot">
        <Line :data="chartData" :options="chartOptions" :plugins="[liveMarkerPlugin]" :update-mode="updateMode" :aria-label="t('admin.dashboard.userTrend.chartLabel', { count: series.length })" />
        <!-- Someone using AG_> now breathes at the end of their line (owner, 6 December: "呼吸闪烁 … for active users").
             The marker carries the user's rank from the list, so it names its user even when that row is scrolled away
             (owner, 7 December: a blinking marker "but no user was linked"). -->
        <span
          v-for="marker in markers"
          :key="marker.id"
          class="ag-live-marker"
          data-testid="dashboard-user-live-marker"
          :data-user-id="marker.id"
          :style="{ left: `${marker.x}px`, top: `${marker.y}px`, '--ag-key': marker.colour }"
          aria-hidden="true"
        ><b class="ag-live-marker-rank" :data-side="marker.side">{{ marker.rank }}</b></span>
      </div>
      <div class="ag-user-trend-list" data-testid="dashboard-user-trend-list">
        <div class="ag-user-trend-panel ag-user-roster">
          <div class="ag-user-trend-row ag-user-trend-columns" aria-hidden="true">
            <span />
            <span>#</span>
            <span>{{ t('admin.dashboard.userTrend.user') }}</span>
            <span class="ag-user-trend-value">{{ metricLabel(dataMetric) }}</span>
            <span class="ag-user-trend-share">{{ t('admin.dashboard.userTrend.share') }}</span>
          </div>
          <ol class="ag-user-trend-rows" :aria-label="t('admin.dashboard.userTrend.listLabel')">
            <li v-for="(user, index) in series" :key="user.id">
              <button
                type="button"
                class="ag-user-trend-row"
                :aria-pressed="!hidden.has(user.id)"
                :data-slot="user.slot ?? 'context'"
                :data-active="highlight === user.id ? 'true' : undefined"
                :title="[user.name, t('admin.dashboard.userTrend.toggle')].join(' · ')"
                @pointerenter="highlight = user.id"
                @pointerleave="highlight = null"
                @focus="highlight = user.id"
                @blur="highlight = null"
                @click="toggle(user.id)"
              >
                <i class="ag-user-trend-key" :style="{ '--ag-key': colourOf(user) }" aria-hidden="true" />
                <span class="ag-user-trend-rank">{{ index + 1 }}</span>
                <span class="ag-user-trend-name">
                  <span class="ag-user-trend-name-text">{{ user.name }}</span>
                  <span v-if="isActive(user.id)" class="ag-live-dot" data-testid="dashboard-user-live" :title="t('admin.dashboard.activeNow')" />
                  <span v-if="isActive(user.id)" class="sr-only">{{ t('admin.dashboard.activeNow') }}</span>
                </span>
                <span class="ag-user-trend-value">{{ format(user.total) }}</span>
                <span class="ag-user-trend-share">{{ sharePercent(user.total, grandTotal) }}</span>
              </button>
            </li>
          </ol>
          <footer class="ag-user-trend-foot">
            <span>{{ t('admin.dashboard.userTrend.summary', { count: series.length, total: format(grandTotal) }) }}</span>
            <button v-if="hidden.size" type="button" class="ag-user-trend-reset" @click="showAll">
              {{ t('admin.dashboard.userTrend.showAll', { count: hidden.size }) }}
            </button>
          </footer>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Line } from '@/components/charts/runtime'
import { CategoryScale, Chart as ChartJS, LineElement, LinearScale, PointElement, Tooltip, type TooltipItem } from 'chart.js'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useAgChartPalette, agOtherColor } from '@/composables/useAgChartPalette'
import { cnyCost } from '@/utils/currency'
import { formatCompactNumber } from '@/utils/format'
import type { UserUsageTrendPoint } from '@/types'
import { useLiveChartMotion } from '@/composables/useLiveChartMotion'
import { buildUserSeries, sharePercent, splitTooltip, withAlpha, type UserSeries, type UserTrendMetric } from './userTrend'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip)

const props = defineProps<{
  points: UserUsageTrendPoint[]
  labels: string[]
  /** The metric the toggle shows as selected (it may still be loading). */
  metric: UserTrendMetric
  /** The metric the loaded points carry. */
  dataMetric: UserTrendMetric
  loading?: boolean
  refreshing?: boolean
  limit?: number
  /** Users with a call in the last few minutes, by id (useActiveUsers). */
  activeUsers?: Map<number, string>
}>()
const emit = defineEmits<{ 'update:metric': [metric: UserTrendMetric] }>()

const { t } = useI18n()
const palette = useAgChartPalette()
const METRICS: UserTrendMetric[] = ['tokens', 'actual_cost']
const limit = computed(() => props.limit ?? 24)
const highlight = ref<number | null>(null)
const hidden = ref<Set<number>>(new Set())

const metricLabel = (metric: UserTrendMetric) => t(metric === 'tokens' ? 'admin.dashboard.tokens' : 'admin.dashboard.actualSpending')
const format = (value: number) => (props.dataMetric === 'tokens' ? formatCompactNumber(value) : `¥${cnyCost(value)}`)

const series = computed(() =>
  buildUserSeries(props.points, props.labels, props.dataMetric, (id) => t('admin.redeem.userPrefix', { id })),
)
const axisLabels = computed(() => (props.labels.length ? props.labels : [...new Set(props.points.map((point) => point.date))].sort()))
const grandTotal = computed(() => series.value.reduce((sum, user) => sum + user.total, 0))

// A refresh keeps what the reader chose: users still in the ranking stay hidden, and the highlight stays while that
// user is still there. A new metric is a new ranking and starts again with everyone shown.
watch(() => props.points, () => {
  const ids = new Set(series.value.map((user) => user.id))
  hidden.value = new Set([...hidden.value].filter((id) => ids.has(id)))
  if (highlight.value !== null && !ids.has(highlight.value)) highlight.value = null
})
watch(() => props.dataMetric, () => {
  hidden.value = new Set()
  highlight.value = null
})

const { updateMode, animation } = useLiveChartMotion(() => props.points)
const isActive = (id: number) => Boolean(props.activeUsers?.has(id))

interface LineEnd { id: number; x: number; y: number; colour: string; side: 'left' | 'right' }
const lineEnds = ref<LineEnd[]>([])
// Reads where every shown line ends after each frame, so a marker rides its line while it animates. Who is active is
// applied afterwards, so a presence poll moves the markers at once instead of waiting for the chart's next frame.
const liveMarkerPlugin = {
  id: 'agLiveMarkers',
  afterDraw(chart: ChartJS) {
    const next: LineEnd[] = []
    chart.data.datasets.forEach((dataset, index) => {
      const id = (dataset as { agUserId?: number }).agUserId
      if (id === undefined || !chart.isDatasetVisible(index)) return
      const points = chart.getDatasetMeta(index).data
      const last = points[points.length - 1]
      if (!last) return
      // The rank sits on the side with room: left of a line that ends at the plot's right edge.
      const side = last.x > chart.chartArea.right - 24 ? 'left' : 'right'
      next.push({ id, x: last.x + chart.canvas.offsetLeft, y: last.y + chart.canvas.offsetTop, colour: String(dataset.borderColor), side })
    })
    const same = next.length === lineEnds.value.length && next.every((end, i) => {
      const before = lineEnds.value[i]!
      return before.id === end.id && Math.abs(before.x - end.x) < 0.5 && Math.abs(before.y - end.y) < 0.5 && before.colour === end.colour && before.side === end.side
    })
    if (!same) lineEnds.value = next
  },
}
const rankOf = computed(() => new Map(series.value.map((user, index) => [user.id, index + 1])))
const markers = computed(() => lineEnds.value
  .filter((end) => isActive(end.id) && rankOf.value.has(end.id))
  .map((end) => ({ ...end, rank: rankOf.value.get(end.id)! })))

function toggle(id: number) {
  const next = new Set(hidden.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  hidden.value = next
}
function showAll() {
  hidden.value = new Set()
}

function colourOf(user: UserSeries): string {
  return user.slot === null ? agOtherColor(palette.value) : palette.value.series[user.slot]!
}

const chartData = computed(() => ({
  labels: axisLabels.value,
  datasets: series.value.map((user) => {
    const active = highlight.value === user.id
    const dimmed = highlight.value !== null && !active
    // A highlighted context user is drawn in ink so it stands apart from the four series inks.
    const base = active && user.slot === null ? palette.value.ink : colourOf(user)
    const colour = dimmed ? withAlpha(base, user.slot === null ? 0.2 : 0.3) : base
    return {
      label: user.name,
      agUserId: user.id,
      data: user.values,
      hidden: hidden.value.has(user.id),
      agStyled: true,
      borderColor: colour,
      backgroundColor: colour,
      pointBackgroundColor: base,
      pointBorderColor: base,
      borderWidth: active ? 3 : user.slot === null ? 1 : 2,
      borderDash: [],
      pointRadius: 0,
      pointHoverRadius: 3,
      tension: 0.15,
      fill: false,
      spanGaps: true,
      // Lower order draws later, on top: the highlighted line, then the series inks, then context.
      order: active ? 0 : user.slot === null ? 2 : 1,
    }
  }),
}))

function valuesAt(index: number): number[] {
  return series.value.filter((user) => !hidden.value.has(user.id)).map((user) => user.values[index] ?? 0)
}

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: animation(),
  interaction: { mode: 'index' as const, intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      // Eight largest values at this time; everyone else is one line in the footer.
      filter: (item: TooltipItem<'line'>) => {
        const value = Number(item.parsed.y)
        return value > 0 && value >= splitTooltip(valuesAt(item.dataIndex)).cut
      },
      itemSort: (a: TooltipItem<'line'>, b: TooltipItem<'line'>) => Number(b.parsed.y) - Number(a.parsed.y),
      callbacks: {
        label: (item: TooltipItem<'line'>) => `${format(Number(item.parsed.y))}  ${item.dataset.label ?? ''}`,
        footer: (items: TooltipItem<'line'>[]) => {
          const index = items[0]?.dataIndex
          if (index === undefined) return ''
          const rest = splitTooltip(valuesAt(index))
          return rest.restCount ? t('admin.dashboard.userTrend.others', { count: rest.restCount, total: format(rest.restTotal) }) : ''
        },
      },
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 8,
        callback: (value: string | number) => (axisLabels.value[Number(value)] ?? String(value)).replace(/^\d{4}-/, ''),
      },
    },
    y: {
      beginAtZero: true,
      ticks: { maxTicksLimit: 6, callback: (value: string | number) => format(Number(value)) },
    },
  },
}))
</script>
