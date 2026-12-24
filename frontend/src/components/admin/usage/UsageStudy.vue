<template>
  <!-- Which model, by whom, how fast (owner, 7 December 2026). The page's period, conditions and model basis drive every
       view, and the selections stay linked: a model lists its users, a user lists their models, a pair reads out below,
       and its button opens the matching records. -->
  <section class="ag-rooms usage-study" style="--ag-rooms: 1" data-testid="usage-study" :aria-label="t('admin.usage.study.title')" :aria-busy="loading">
    <div v-if="error || !snapshot || !snapshot.models.length" class="ag-plot-room">
      <TitleCard :title="t('admin.usage.study.title')" />
      <div v-if="error" class="ag-room-state usage-study-state"><EmptyState role="alert" shape="plot" compact retry :title="t('admin.usage.study.failed')" @retry="load" /></div>
      <div v-else-if="!snapshot" class="ag-room-state usage-study-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('common.loading') }}</span></div>
      <div v-else class="ag-room-state usage-study-state"><EmptyState shape="plot" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
    </div>

    <template v-else>
      <ChartTwins>
        <!-- 1. Activity: completed requests per bucket, one line per busy model, the rest summed. -->
        <section class="ag-plot-room" :aria-label="t('admin.usage.study.activity')">
          <TitleCard :title="t('admin.usage.study.activity')" />
          <p v-if="loadedAt" class="sr-only" data-testid="usage-study-freshness">{{ t('admin.usage.study.updated', { time: loadedAt }) }}</p>
          <div class="ag-plot-body"><div class="ag-user-trend-plot">
            <Line :data="activityData" :options="activityOptions" :aria-label="t('admin.usage.study.activityLabel')" />
          </div></div>
        </section>

        <!-- 2. Composition: models or users by one measure. It is the plot's key, and the chosen row drives the rooms below. -->
        <section class="ag-plot-room" :aria-label="t('admin.usage.study.composition')">
          <TitleCard
            :title="t('admin.dashboard.usageBreakdownTitle')"
            :left="{ value: pivot, label: t('admin.usage.study.groupBy'), testid: 'usage-study-pivot', options: [{ value: 'models', label: t('admin.usage.study.models') }, { value: 'users', label: t('admin.usage.study.users') }] }"
            :right="{ value: measure, label: t('admin.usage.study.measure'), testid: 'usage-study-measure', options: (['requests', 'tokens', 'actual_cost'] as const).map((value) => ({ value, label: t(`admin.usage.study.measures.${value}`) })) }"
            @update:left="setPivot($event as typeof pivot)"
            @update:right="measure = $event as typeof measure"
          />
          <div class="usage-study-key"><div>
            <ChartKey
              :sections="compositionKey"
              :caption="t(`admin.usage.study.${pivot}`)"
              :footer="pivot === 'users' && snapshot.users_truncated ? t('admin.usage.study.usersCut', { count: snapshot.users.length }) : ''"
              :chosen="chosen?.key ?? null"
              pick-testid="usage-study-pick"
              @pick="choose"
            />
          </div></div>
        </section>
      </ChartTwins>

      <ChartTwins>
        <!-- 3. Speed of the selection, on one shared axis: the bar runs from the slow tail (p10) to the median. -->
        <section class="ag-plot-room" :aria-label="t('admin.usage.study.performance')" aria-live="polite">
          <TitleCard :title="t('admin.usage.study.performance')" />
          <p class="sr-only" data-testid="usage-study-focus">{{ focusCaption }}</p>
          <div class="usage-study-axis" aria-hidden="true"><span>0</span><span>{{ Number((scale / 2).toFixed(2)) }}</span><span>{{ scale }} {{ t('admin.usage.study.rateUnit') }}</span></div>
          <ol class="usage-study-list" data-testid="usage-study-speeds">
            <li v-for="row in performance" :key="row.key">
              <button type="button" class="usage-study-row" :title="t('admin.usage.study.key')" :aria-pressed="focused?.key === row.key" :data-testid="`usage-study-speed-${row.key}`" @click="focusKey = row.key">
                <span class="usage-study-name" data-testid="usage-study-speed-name">{{ row.label }}</span>
                <span class="usage-study-value">{{ row.group.output_rate.p50 == null ? '—' : formatRate(row.group.output_rate.p50) }}</span>
                <span v-if="row.group.output_rate.p50 != null" class="usage-study-track" role="img" :aria-label="rangeLabel(row)"><i :style="spanStyle(row)" /></span>
                <span v-else class="usage-study-none">{{ t('admin.usage.study.noRate') }}</span>
              </button>
            </li>
          </ol>
        </section>

        <!-- 4. The pair in focus, read out, with the way to its records as its floor. -->
        <section v-if="focused" class="ag-plot-room" data-testid="usage-study-detail" :aria-label="detailTitle">
          <header class="ag-title-card">
            <div class="ag-title-side" />
            <h3 :title="detailTitle"><span class="usage-study-name">{{ focused.label }}</span></h3>
            <div class="ag-title-side" />
          </header>
          <dl class="ag-rooms ag-figures" style="--ag-rooms: 2">
            <div v-for="figure in detailFigures" :key="figure.label">
              <dt>{{ figure.label }}</dt>
              <dd><GlitchValue :value="figure.value" /></dd>
              <dd class="ag-figure-note">{{ figure.note }}</dd>
            </div>
          </dl>
          <p v-if="modelSource !== 'requested' && focused.model" class="usage-study-note">{{ t('admin.usage.study.basisNote') }}</p>
          <div class="ag-floor usage-study-floor"><button type="button" class="btn btn-secondary" data-testid="usage-study-drill" @click="drill">{{ t('admin.usage.study.showRequests') }}</button></div>
        </section>
      </ChartTwins>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ChartKey from '@/components/charts/ChartKey.vue'
import ChartTwins from '@/components/charts/ChartTwins.vue'
import type { ChartKeySection } from '@/components/charts/chartKey'
import { seriesLine } from '@/components/charts/inspector'
import { Line } from '@/components/charts/runtime'
import { CategoryScale, Chart as ChartJS, LineElement, LinearScale, PointElement, Tooltip, type TooltipItem } from 'chart.js'
import { adminAPI } from '@/api/admin'
import { USAGE_PERFORMANCE_OTHERS, type UsagePerformanceResponse } from '@/api/admin/usage'
import { agOtherColor, agSeriesColors, useAgChartPalette } from '@/composables/useAgChartPalette'
import { formatCny } from '@/utils/currency'
import { formatCompactNumber } from '@/utils/format'
import { compositionRows, groupKey, performanceRows, speedPosition, speedScale, type PerformanceRow, type StudyMeasure, type StudyPivot } from './usageStudy'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip)

const props = defineProps<{
  startDate: string
  endDate: string
  /** The page's filters (user, key, account, group, request type, billing type): the study narrows the same way. */
  filters: Record<string, unknown>
  modelSource: 'requested' | 'upstream' | 'mapping'
  granularity: 'hour' | 'day'
  /** The page's time buckets, so this chart draws the same hours as the one above it. */
  labels?: string[]
  /** Bumped by the page's apply/refresh, so the study reloads with everything else. */
  reloadToken?: number
}>()
const emit = defineEmits<{ drill: [selection: { model?: string; userId?: number; userName?: string }] }>()

const { t, locale } = useI18n()
const palette = useAgChartPalette()
const snapshot = ref<UsagePerformanceResponse | null>(null)
const loading = ref(false)
const error = ref(false)
const loadedAt = ref('')
const pivot = ref<StudyPivot>('models')
const measure = ref<StudyMeasure>('requests')
const chosenKey = ref<string | null>(null)
const focusKey = ref<string | null>(null)
let controller: AbortController | null = null

const fallbackName = (id: number) => t('admin.redeem.userPrefix', { id })

async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = false
  try {
    const result = await adminAPI.usage.getPerformance({
      ...(props.filters as object),
      start_date: props.startDate,
      end_date: props.endDate,
      model_source: props.modelSource,
      granularity: props.granularity,
    }, { signal: current.signal })
    if (current.signal.aborted) return
    snapshot.value = result
    loadedAt.value = new Date().toLocaleTimeString(locale.value === 'zh' ? 'zh-CN' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError' || (err as { code?: string })?.code === 'ERR_CANCELED') return
    error.value = true
  } finally {
    if (controller === current) loading.value = false
  }
}

watch(() => [props.startDate, props.endDate, props.modelSource, props.granularity, props.reloadToken, JSON.stringify(props.filters)], load, { immediate: true })
onBeforeUnmount(() => controller?.abort())

const composition = computed(() => compositionRows(snapshot.value, pivot.value, measure.value, fallbackName))
// A selection survives a refresh while its row is still there; otherwise the busiest row is chosen.
const chosen = computed(() => composition.value.find((row) => row.key === chosenKey.value) ?? composition.value[0] ?? null)
watch(composition, (rows) => {
  if (!rows.some((row) => row.key === chosenKey.value)) chosenKey.value = rows[0]?.key ?? null
})
const performance = computed(() => performanceRows(snapshot.value, pivot.value, chosen.value, fallbackName))
const focused = computed(() => performance.value.find((row) => row.key === focusKey.value) ?? performance.value[0] ?? null)
watch(performance, (rows) => {
  if (!rows.some((row) => row.key === focusKey.value)) focusKey.value = rows[0]?.key ?? null
})
const scale = computed(() => speedScale(performance.value))

function setPivot(next: StudyPivot) {
  if (pivot.value === next) return
  pivot.value = next
  chosenKey.value = null
  focusKey.value = null
}
function choose(key: string) {
  chosenKey.value = key
  focusKey.value = null
}

const focusCaption = computed(() => {
  if (!chosen.value) return ''
  return pivot.value === 'models'
    ? t('admin.usage.study.usersOf', { model: chosen.value.label })
    : t('admin.usage.study.modelsOf', { user: chosen.value.label })
})
const detailTitle = computed(() => {
  const row = focused.value
  if (!row) return ''
  return `${row.model} · ${row.userName}`
})

// Activity: the busiest models in series inks with distinct dashes, the rest as one grey line. The chosen model (or
// the chosen user's models) stays at full strength; the others step back but stay visible.
const DASHES = [[], [6, 4], [2, 3], [10, 3, 2, 3], [14, 4], [4, 3, 4, 8]]
const buckets = computed(() => {
  const own = [...new Set((snapshot.value?.activity ?? []).map((point) => point.bucket))].sort()
  // The page's buckets hold only when they cover these: a request may have finished in an hour the trend has not seen.
  return props.labels?.length && own.every((bucket) => props.labels!.includes(bucket)) ? props.labels : own
})
const highlightedModels = computed(() => {
  if (!chosen.value || !snapshot.value) return new Set<string>()
  if (pivot.value === 'models') return new Set([chosen.value.group.model ?? ''])
  return new Set(snapshot.value.pairs.filter((pair) => pair.user_id === chosen.value!.group.user_id).map((pair) => pair.model ?? ''))
})
const activityLines = computed(() => {
  const points = snapshot.value?.activity ?? []
  const models = [...new Set(points.map((point) => point.model))]
  const named = models.filter((model) => model !== USAGE_PERFORMANCE_OTHERS)
  const place = (model: string) => snapshot.value!.models.findIndex((entry) => entry.model === model)
  const ordered = [...named.sort((a, b) => place(a) - place(b)), ...models.filter((model) => model === USAGE_PERFORMANCE_OTHERS)]
  const colours = agSeriesColors(palette.value, named.length)
  // The inspector's ground is the page's ink, so past the series inks a grey takes the other theme's counterpart there.
  const inverse = agSeriesColors({ ...palette.value, dark: !palette.value.dark }, named.length)
  return ordered.map((model, index) => {
    const others = model === USAGE_PERFORMANCE_OTHERS
    const counts = new Map(points.filter((point) => point.model === model).map((point) => [point.bucket, point.requests]))
    return {
      model,
      label: others ? t('admin.usage.study.others') : model,
      colour: others ? agOtherColor(palette.value) : colours[index]!,
      swatch: others ? agOtherColor(palette.value) : (index < palette.value.series.length ? colours : inverse)[index]!,
      dash: others ? [1, 3] : DASHES[index % DASHES.length]!,
      // A chosen model without a line of its own is part of the grey one.
      active: others ? [...highlightedModels.value].some((name) => !named.includes(name)) : highlightedModels.value.has(model),
      values: buckets.value.map((bucket) => counts.get(bucket) ?? 0),
    }
  })
})
const activityData = computed(() => ({
  labels: buckets.value,
  datasets: activityLines.value.map((line) => {
    const dim = !line.active && activityLines.value.some((other) => other.active)
    return {
      label: line.label,
      data: line.values,
      agStyled: true,
      borderColor: dim ? `${line.colour}55` : line.colour,
      backgroundColor: line.colour,
      borderDash: line.dash,
      borderWidth: line.active ? 2.5 : 1.5,
      pointRadius: buckets.value.length === 1 ? 3 : 0,
      pointHoverRadius: 3,
      tension: 0.15,
      fill: false,
      order: line.active ? 0 : 1,
    }
  }),
}))
const activityOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: {
      label: (item: TooltipItem<'line'>) => seriesLine(item, formatInteger),
      // The lines that step back on the plot keep their full ink here.
      labelColor: (item: { datasetIndex: number }) => { const colour = activityLines.value[item.datasetIndex]?.swatch ?? ''; return { borderColor: colour, backgroundColor: colour } },
    } },
  },
  scales: {
    x: { offset: buckets.value.length === 1, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, callback(this: { getLabelForValue(v: number): string }, value: string | number) { return this.getLabelForValue(Number(value)).replace(/^\d{4}-/, '') } } },
    y: { beginAtZero: true, ticks: { precision: 0, maxTicksLimit: 5 } },
  },
}))
/** The list beside the plot: ranked by the measure, each model with its line as drawn. */
const compositionKey = computed<ChartKeySection[]>(() => {
  // A model outside the busiest ones is part of the grey line; users have none of their own.
  const drawn = pivot.value === 'models' ? activityLines.value : []
  const lines = new Map(drawn.map((line) => [`m:${line.model}`, line]))
  const rest = lines.get(`m:${USAGE_PERFORMANCE_OTHERS}`)
  return [{
    key: 'composition',
    title: t('admin.usage.study.composition'),
    valueLabel: t(`admin.usage.study.measures.${measure.value}`),
    shareLabel: t('admin.dashboard.userTrend.share'),
    rows: composition.value.map((row) => ({
      key: row.key, label: row.label, value: formatMeasure(row.value), share: formatShare(row.share),
      colour: (lines.get(row.key) ?? rest)?.colour ?? '', dash: (lines.get(row.key) ?? rest)?.dash, toggle: false,
    })),
  }]
})

const formatInteger = (value: number) => Math.round(value).toLocaleString()
function formatMeasure(value: number) {
  if (measure.value === 'actual_cost') return formatCny(value, 2)
  if (measure.value === 'tokens') return formatCompactNumber(value)
  return formatInteger(value)
}
const formatShare = (share: number) => `${share >= 10 ? share.toFixed(0) : share.toFixed(1)}%`
const formatRate = (value: number) => (value >= 100 ? value.toFixed(0) : value.toFixed(1))
function spanStyle(row: PerformanceRow) {
  const p10 = speedPosition(row.group.output_rate.p10, scale.value) ?? 0
  const p50 = speedPosition(row.group.output_rate.p50, scale.value) ?? 0
  return { left: `${Math.min(p10, p50)}%`, width: `${Math.abs(p50 - p10)}%` }
}
function rangeLabel(row: PerformanceRow) {
  const rate = row.group.output_rate
  if (rate.p50 == null) return t('admin.usage.study.noRate')
  return t('admin.usage.study.rangeLabel', { p10: formatRate(rate.p10 ?? rate.p50), p50: formatRate(rate.p50) })
}
const detailFigures = computed(() => {
  const group = focused.value?.group
  if (!group) return []
  const { output_rate: rate, first_token: first } = group
  return [
    { label: t('admin.usage.study.measures.requests'), value: formatInteger(group.requests), note: `${formatCompactNumber(group.tokens)} ${t('admin.usage.study.measures.tokens')}` },
    { label: t('admin.usage.study.measures.actual_cost'), value: formatCny(group.actual_cost, 2), note: group.requests ? t('admin.usage.study.each', { cost: formatCny(group.actual_cost / group.requests, 4) }) : '\u00a0' },
    { label: t('admin.usage.study.slowTail'), value: rate.p10 == null ? '—' : formatRate(rate.p10), note: rate.samples ? t('admin.usage.study.samples', { count: rate.samples }) : t('admin.usage.study.noRate') },
    { label: t('admin.usage.study.firstToken'), value: first.p50_ms == null ? '—' : `${(first.p50_ms / 1000).toFixed(2)}s`, note: first.p50_ms == null ? t('admin.usage.study.noTtft') : t('admin.usage.study.times', { count: first.samples }) },
  ]
})
function drill() {
  const row = focused.value
  if (!row) return
  emit('drill', { model: props.modelSource === 'requested' ? row.model || undefined : undefined, userId: row.userId ?? undefined, userName: row.userName })
}
defineExpose({ reload: load, groupKey })
</script>

<style scoped>
/* The states keep the plot's height, so nothing below moves when the figures arrive. */
.usage-study-state { min-height: 368px; }
/* The name and its median, then the bar from wall to wall on the axis they all share. The room holds five rows, whoever is
   chosen above, so nothing below moves; the rest scroll. */
.usage-study-axis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: center; box-sizing: border-box; height: var(--ag-control); padding: 0 var(--ag-space-06); font-size: var(--ag-type-caption); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
:root body .usage-study-axis:not(#ag) { border-bottom: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.usage-study-axis > :first-child { text-align: left; }
.usage-study-axis > :last-child { text-align: right; }
.usage-study-list { height: calc(var(--ag-row-list-tall) * 5); margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; list-style: none; }
:root body .usage-study-row:not(#ag) { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: center; gap: var(--ag-space-02) var(--ag-space-05); box-sizing: border-box; width: 100%; height: var(--ag-row-list-tall); padding: 0 var(--ag-space-06); border: 0 !important; background: transparent !important; color: var(--ag-ink) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; }
:root body .usage-study-row *:not(#ag) { color: inherit !important; }
.usage-study-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.usage-study-value { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
:root body .usage-study-none:not(#ag) { grid-column: 1 / -1; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.usage-study-track { position: relative; grid-column: 1 / -1; display: block; box-sizing: border-box; height: var(--ag-space-04); border: var(--ag-line) solid var(--ag-rule); overflow: hidden; }
:root body .usage-study-track > i:not(#ag) { position: absolute; inset-block: 0; min-width: 2px; background: var(--ag-series-1) !important; }
/* The chosen row carries the zone's bar at the wall, as in the list above it. */
:root body .usage-study-row[aria-pressed='true']:not(#ag)::before { content: ''; position: absolute; inset: 0 auto 0 0; width: var(--ag-line-current); background: var(--ag-zone); }
:root body .usage-study-row[aria-pressed='true'] > .usage-study-name:not(#ag) { font-weight: 600; }
:root body .usage-study-row:hover > .usage-study-name:not(#ag) { text-decoration: underline; text-underline-offset: 4px; }
:root body .usage-study-row:focus-visible:not(#ag) { outline: 2px solid var(--ag-ink); outline-offset: -4px; }
:root body .usage-study-note:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
:root body .usage-study-floor:not(#ag) { flex: none; border-top: 1px solid var(--ag-wall) !important; }
/* The words keep one line: the button is as wide as they are. */
:root body .usage-study-floor > .btn:not(#ag) { flex-basis: auto; white-space: nowrap; }
/* Beside the plot the key has the plot's height and scrolls inside it; under the plot it ends with its last row. */
.usage-study-key { position: relative; flex: 1; min-height: 368px; background: var(--ag-paper); }
.usage-study-key > div { position: absolute; inset: 0; display: flex; overflow-y: auto; overscroll-behavior: contain; }
.usage-study-key :deep(.ag-chart-key) { min-width: 0; }
@container chart-twins (min-width: 56rem) {
  .ag-plot-body, .ag-plot-body > .ag-user-trend-plot { flex: 1; }
  .ag-plot-body > .ag-user-trend-plot { max-height: none; aspect-ratio: auto; }
  .ag-user-trend-plot > :deep(canvas) { position: absolute; }
}
@container chart-twins (max-width: 55.99rem) {
  .usage-study-list { height: auto; max-height: calc(var(--ag-row-list-tall) * 5); }
  .usage-study-key { min-height: 0; }
  .usage-study-key > div { position: static; }
}
@media (max-width: 767px) { :root body .usage-study-row:not(#ag), :root body .usage-study-axis:not(#ag) { padding-inline: var(--ag-space-05); } }
</style>
