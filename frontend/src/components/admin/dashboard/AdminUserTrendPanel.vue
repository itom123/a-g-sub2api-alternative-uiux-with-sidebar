<template>
  <section class="card ag-plot-room" data-testid="dashboard-user-trend" :aria-busy="loading || refreshing">
    <TitleCard
      :title="t('admin.dashboard.recentUsage')"
      :right="{ value: metric, label: t('admin.dashboard.userTrend.metric'), options: METRICS.map((value) => ({ value, label: metricLabel(value) })) }"
      @update:right="emit('update:metric', $event as typeof metric)"
    />

    <div v-if="loading && !series.length" class="ag-room-state user-trend-state"><LoadingSpinner size="md" /></div>
    <div v-else-if="!series.length" class="ag-room-state user-trend-state"><EmptyState shape="plot" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
    <div v-else class="ag-rooms" data-stack style="--ag-rooms: 2">
      <div class="ag-plot-body"><div class="ag-user-trend-plot">
        <Line :data="chartData" :options="chartOptions" :plugins="[liveMarkerPlugin, readingPlugin]" :update-mode="updateMode" :aria-label="t('admin.dashboard.userTrend.chartLabel', { count: series.length })" />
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
      </div></div>
      <div class="ag-user-trend-list" data-testid="dashboard-user-trend-list">
        <div class="ag-user-trend-panel ag-user-roster">
          <div class="ag-user-trend-row ag-user-trend-columns" aria-hidden="true">
            <span class="ag-user-trend-check" />
            <span />
            <span>#</span>
            <span>{{ moment === null ? t('admin.dashboard.userTrend.user') : axisLabels[moment]?.replace(/^\d{4}-/, '') }}</span>
            <span class="ag-user-trend-value">{{ metricLabel(dataMetric) }}</span>
            <span class="ag-user-trend-share">{{ t('admin.dashboard.userTrend.share') }}</span>
          </div>
          <ol ref="rows" class="ag-user-trend-rows" :aria-label="t('admin.dashboard.userTrend.listLabel')">
            <li v-for="(user, index) in series" :key="user.id">
              <button
                type="button"
                class="ag-user-trend-row"
                :aria-pressed="!hidden.has(user.id)"
                :data-slot="user.slot ?? 'context'"
                :data-active="highlight === user.id ? 'true' : undefined"
                :title="[user.name, t('admin.dashboard.userTrend.toggle')].join(' · ')"
                @pointerenter="point($event, user.id)"
                @pointerdown="point($event, user.id)"
                @pointerleave="highlight = chosen"
                @focus="($event.target as Element).matches(':focus-visible') && (highlight = user.id)"
                @blur="highlight = chosen"
                @click="toggle(user.id)"
              >
                <i class="ag-check ag-user-trend-check" aria-hidden="true" />
                <i class="ag-user-trend-key" :style="{ '--ag-key': colourOf(user) }" aria-hidden="true" />
                <span class="ag-user-trend-rank">{{ index + 1 }}</span>
                <span class="ag-user-trend-name">
                  <span class="ag-user-trend-name-text">{{ user.name }}</span>
                  <span v-if="isActive(user.id)" class="ag-live-dot" data-testid="dashboard-user-live" :title="t('admin.dashboard.activeNow')" />
                  <span v-if="isActive(user.id)" class="sr-only">{{ t('admin.dashboard.activeNow') }}</span>
                </span>
                <span class="ag-user-trend-value">{{ format(figure(user)) }}</span>
                <span class="ag-user-trend-share">{{ sharePercent(figure(user), figureTotal) }}</span>
              </button>
            </li>
          </ol>
          <footer class="ag-user-trend-foot">
            <span>{{ t('admin.dashboard.userTrend.summary', { count: series.length, total: format(figureTotal) }) }}</span>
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
import TitleCard from '@/components/common/TitleCard.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Line } from '@/components/charts/runtime'
import { CategoryScale, Chart as ChartJS, LineElement, LinearScale, PointElement, Tooltip, type TooltipItem } from 'chart.js'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { seriesLine } from '@/components/charts/inspector'
import { followChartInspection } from '@/utils/chartInspection'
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
  /** Users with a call in the last few minutes, by id (useActiveUsers). */
  activeUsers?: Map<number, string>
}>()
const emit = defineEmits<{ 'update:metric': [metric: UserTrendMetric] }>()

const { t } = useI18n()
const palette = useAgChartPalette()
const METRICS: UserTrendMetric[] = ['tokens', 'actual_cost']
const highlight = ref<number | null>(null)
const hidden = ref<Set<number>>(new Set())
/** A line that is switched off cannot stand out, so its row leaves the others at full strength. */
const pointed = computed(() => (highlight.value !== null && !hidden.value.has(highlight.value) ? highlight.value : null))

const metricLabel = (metric: UserTrendMetric) => t(metric === 'tokens' ? 'admin.dashboard.tokens' : 'admin.dashboard.actualSpending')
const format = (value: number) => (props.dataMetric === 'tokens' ? formatCompactNumber(value) : `¥${cnyCost(value)}`)

const series = computed(() =>
  buildUserSeries(props.points, props.labels, props.dataMetric, (id) => t('admin.redeem.userPrefix', { id })),
)
const axisLabels = computed(() => (props.labels.length ? props.labels : [...new Set(props.points.map((point) => point.date))].sort()))
/** The moment a finger or the keyboard chose in the plot. The list then reads that moment, in the range's order. */
const moment = ref<number | null>(null)
const figure = (user: UserSeries) => (moment.value === null ? user.total : user.values[moment.value] ?? 0)
const figureTotal = computed(() => series.value.reduce((sum, user) => sum + figure(user), 0))
/** The user whose line a tap meant: their row is lit and in sight until the moment is let go. */
const chosen = ref<number | null>(null)
const rows = ref<HTMLElement | null>(null)
const readingPlugin = {
  id: 'agUserReading',
  afterInit(chart: ChartJS) {
    followChartInspection(chart, (index, near) => {
      moment.value = index
      if (near === undefined) return
      const user = near === null ? undefined : series.value[near]
      chosen.value = highlight.value = user?.id ?? null
      const list = rows.value
      const row = user && list?.children[near!] as HTMLElement | undefined
      if (list && row) list.scrollTop = row.offsetTop - list.offsetTop - (list.clientHeight - row.offsetHeight) / 2
    })
  },
  afterDestroy(chart: ChartJS) { followChartInspection(chart) },
}
/** A mouse lights what it is over. A finger lights what it holds, and lifting it puts the light out. */
function point(event: PointerEvent, id: number) {
  if (event.pointerType !== 'touch' || event.type === 'pointerdown') highlight.value = id
}

// A refresh keeps what the reader chose: users still in the ranking stay hidden, and the highlight stays while that
// user is still there. A new metric is a new ranking and starts again with everyone shown.
watch(() => props.points, () => {
  if (moment.value !== null && moment.value >= axisLabels.value.length) moment.value = null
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
    const active = pointed.value === user.id
    const dimmed = pointed.value !== null && !active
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
      pointRadius: axisLabels.value.length === 1 ? 3 : 0,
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
        label: (item: TooltipItem<'line'>) => seriesLine(item, format),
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
      // One time alone stands in the middle of the plot, as in the chart above.
      offset: axisLabels.value.length === 1,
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

<style scoped>
/* The states keep the plot's own height, so the rooms below never move. */
.user-trend-state { min-height: 368px; }
/* Beside its list the plot is as tall as the list, so the air over it and under it is that of the plot above. */
@media (min-width: 768px) {
  .ag-plot-body > .ag-user-trend-plot { flex: 1; max-height: none; aspect-ratio: auto; }
  .ag-user-trend-plot > :deep(canvas) { position: absolute; }
}
/* One line a user at every width: seven rows of 40px fill the list to its foot, and the name in full is the row's hint. */
:root body .ag-user-trend-list .ag-user-trend-row:not(#ag):not(#ag) { box-sizing: border-box; --share: 60px; grid-template-columns: 20px 20px minmax(0, 1fr) auto var(--share); column-gap: var(--ag-space-03); height: var(--ag-control); min-height: var(--ag-control); padding-block: 0; }
@media (max-width: 1279px) { :root body .ag-user-trend-list .ag-user-trend-row:not(#ag):not(#ag) { --share: 44px; } }
@media (max-width: 389px) { :root body .ag-user-trend-list .ag-user-trend-row:not(#ag):not(#ag) { padding-inline: var(--ag-space-05); } }
:root body .ag-user-trend-list .ag-user-trend-row > :is(.ag-user-trend-name, .ag-user-trend-value):not(#ag) { grid-column: auto; }
.ag-user-trend-name-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A finger sees that a press hides a line, and reads a long name on two lines, because it has no hint to hover for. */
:root body .ag-user-trend-check:not(#ag):not(#ag) { display: none; }
@media (pointer: coarse) {
  :root body .ag-user-trend-check:not(#ag):not(#ag) { display: block; }
  :root body .ag-user-trend-row[aria-pressed='true'] > .ag-user-trend-check:not(#ag):not(#ag):not(#ag) { background: var(--ag-paper) var(--ag-check-on) center / 13px 13px no-repeat !important; }
  :root body .ag-user-trend-list .ag-user-trend-row:not(#ag):not(#ag) { grid-template-columns: 16px 16px 16px minmax(0, 1fr) auto var(--share); }
  .ag-user-trend-name { line-height: var(--ag-lead-caption); }
  .ag-user-trend-name-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; }
}
/* Half a row shows that the list goes on; at its end the page scrolls on. */
@media (max-width: 1023px) { .ag-user-trend-list .ag-user-trend-rows { max-height: 300px; overscroll-behavior: auto; } }
/* On a phone nothing stands beside the list, so it ends with its last row. */
@media (max-width: 767px) { :root body .ag-set .ag-user-trend-list:not(#ag):not(#ag) { min-height: 0; } }
</style>
