<template>
  <!-- Which model, by whom, how fast (owner, 7 December 2026). One heading; the page's period, filters and model basis
       drive every view; selections stay linked: a model lists its users, a user lists their models, and a row opens the
       matching requests in the records below. -->
  <section class="card ag-study" data-testid="usage-study" :aria-busy="loading">
    <header class="ag-study-head">
      <h2 class="ag-study-title">{{ t('admin.usage.study.title') }}</h2>
      <p class="ag-study-scope">
        <span>{{ t(`admin.usage.study.basis.${modelSource}`) }}</span>
        <span v-if="loadedAt" data-testid="usage-study-freshness">{{ t('admin.usage.study.updated', { time: loadedAt }) }}</span>
      </p>
    </header>

    <p v-if="error" class="ag-study-state" role="status">{{ t('admin.usage.study.failed') }}</p>
    <p v-else-if="loading && !snapshot" class="ag-study-state" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="snapshot && !snapshot.models.length" class="ag-study-state" role="status">{{ t('admin.dashboard.noDataAvailable') }}</p>

    <template v-else-if="snapshot">
      <!-- 1. Activity: completed requests per bucket, one line per busy model, the rest summed. -->
      <section class="ag-study-module" :aria-label="t('admin.usage.study.activity')">
        <div class="ag-study-line">
          <h3>{{ t('admin.usage.study.activity') }}</h3>
          <span class="ag-study-quiet">{{ t(`admin.usage.study.perBucket.${snapshot.granularity}`) }}</span>
        </div>
        <div class="ag-study-plot">
          <Line :data="activityData" :options="activityOptions" :aria-label="t('admin.usage.study.activityLabel')" />
        </div>
        <ul class="ag-study-legend" :aria-label="t('admin.usage.study.legend')">
          <li v-for="line in activityLines" :key="line.model" :data-active="line.active ? 'true' : undefined">
            <i :style="{ '--ag-key': line.colour }" :data-dash="line.dashed ? 'true' : undefined" aria-hidden="true" />{{ line.label }}
          </li>
        </ul>
      </section>

      <div class="ag-study-split">
        <!-- 2. Composition: Models / Users, one measure, ranked with thin share meters. -->
        <section class="ag-study-module" :aria-label="t('admin.usage.study.composition')">
          <div class="ag-study-tools">
            <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('admin.usage.study.groupBy')">
              <button type="button" :aria-pressed="pivot === 'models'" data-testid="usage-study-models" @click="setPivot('models')">{{ t('admin.usage.study.models') }}</button>
              <button type="button" :aria-pressed="pivot === 'users'" data-testid="usage-study-users" @click="setPivot('users')">{{ t('admin.usage.study.users') }}</button>
            </div>
            <label class="ag-study-measure">
              <span>{{ t('admin.usage.study.measure') }}</span>
              <select v-model="measure" data-testid="usage-study-measure">
                <option value="requests">{{ t('admin.usage.study.measures.requests') }}</option>
                <option value="tokens">{{ t('admin.usage.study.measures.tokens') }}</option>
                <option value="actual_cost">{{ t('admin.usage.study.measures.actual_cost') }}</option>
              </select>
            </label>
          </div>
          <ol class="ag-study-picks">
            <li v-for="row in composition" :key="row.key">
              <button
                type="button"
                class="ag-study-pick"
                :aria-pressed="chosenKey === row.key"
                :data-testid="`usage-study-pick-${row.key}`"
                @click="choose(row.key)"
              >
                <span class="ag-study-pick-line">
                  <strong>{{ row.label }}</strong>
                  <span>{{ formatMeasure(row.value) }} <span class="ag-study-quiet">{{ formatShare(row.share) }}</span></span>
                </span>
                <span class="ag-study-track" aria-hidden="true"><span :style="{ width: `${row.share}%` }" /></span>
              </button>
            </li>
          </ol>
          <p v-if="pivot === 'users' && snapshot.users_truncated" class="ag-study-quiet">{{ t('admin.usage.study.usersCut', { count: snapshot.users.length }) }}</p>
        </section>

        <!-- 3. Performance for the selection: p10 → median on one shared axis, sample counts, first token apart. -->
        <section class="ag-study-module" :aria-label="t('admin.usage.study.performance')" aria-live="polite">
          <div class="ag-study-line">
            <h3>{{ t('admin.usage.study.performance') }}</h3>
            <span class="ag-study-quiet">{{ t('admin.usage.study.rateUnit') }}</span>
          </div>
          <p class="ag-study-quiet" data-testid="usage-study-focus">{{ focusCaption }}</p>
          <div class="ag-study-axis" aria-hidden="true"><span>0</span><span>{{ formatRate(scale / 2) }}</span><span>{{ formatRate(scale) }}</span></div>
          <ol class="ag-study-speeds">
            <li v-for="row in performance" :key="row.key" :data-active="focusKey === row.key ? 'true' : undefined">
              <button type="button" class="ag-study-speed" :aria-pressed="focusKey === row.key" :data-testid="`usage-study-speed-${row.key}`" @click="focusKey = row.key">
                <span class="ag-study-speed-name">{{ row.label }}</span>
                <span class="ag-study-range" :aria-label="rangeLabel(row)">
                  <template v-if="row.group.output_rate.p50 != null">
                    <span class="ag-study-range-span" :style="spanStyle(row)" />
                    <i class="ag-study-range-dot" :style="{ left: `${speedPosition(row.group.output_rate.p50, scale)}%` }" />
                  </template>
                </span>
                <span class="ag-study-speed-rate">{{ row.group.output_rate.p50 == null ? '—' : formatRate(row.group.output_rate.p50) }}</span>
              </button>
              <p class="ag-study-sub">{{ subline(row) }}</p>
            </li>
          </ol>
          <p class="ag-study-quiet">{{ t('admin.usage.study.key') }}</p>
          <div v-if="focused" class="ag-study-detail" data-testid="usage-study-detail">
            <strong>{{ detailTitle }}</strong>
            <p>{{ t('admin.usage.study.detailLine', { requests: formatInteger(focused.group.requests), tokens: formatCompactNumber(focused.group.tokens), cost: `¥${cnyNumber(focused.group.actual_cost, 2)}` }) }}</p>
            <button type="button" class="btn btn-secondary btn-sm" data-testid="usage-study-drill" @click="drill">{{ t('admin.usage.study.showRequests') }}</button>
            <p v-if="modelSource !== 'requested' && focused.model" class="ag-study-quiet">{{ t('admin.usage.study.basisNote') }}</p>
          </div>
        </section>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Line } from '@/components/charts/runtime'
import { CategoryScale, Chart as ChartJS, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { adminAPI } from '@/api/admin'
import { USAGE_PERFORMANCE_OTHERS, type UsagePerformanceResponse } from '@/api/admin/usage'
import { agOtherColor, agSeriesColors, useAgChartPalette } from '@/composables/useAgChartPalette'
import { cnyNumber } from '@/utils/currency'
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
const buckets = computed(() => [...new Set((snapshot.value?.activity ?? []).map((point) => point.bucket))].sort())
const highlightedModels = computed(() => {
  if (!chosen.value || !snapshot.value) return new Set<string>()
  if (pivot.value === 'models') return new Set([chosen.value.group.model ?? ''])
  return new Set(snapshot.value.pairs.filter((pair) => pair.user_id === chosen.value!.group.user_id).map((pair) => pair.model ?? ''))
})
const activityLines = computed(() => {
  const models = [...new Set((snapshot.value?.activity ?? []).map((point) => point.model))]
  const named = models.filter((model) => model !== USAGE_PERFORMANCE_OTHERS)
  const ordered = [...named.sort((a, b) => (snapshot.value!.models.findIndex((m) => m.model === a)) - (snapshot.value!.models.findIndex((m) => m.model === b))), ...models.filter((model) => model === USAGE_PERFORMANCE_OTHERS)]
  const colours = agSeriesColors(palette.value, named.length)
  return ordered.map((model, index) => {
    const others = model === USAGE_PERFORMANCE_OTHERS
    return {
      model,
      label: others ? t('admin.usage.study.others') : model,
      colour: others ? agOtherColor(palette.value) : colours[index]!,
      dash: others ? [1, 3] : DASHES[index % DASHES.length]!,
      dashed: others || index % DASHES.length > 0,
      active: !others && highlightedModels.value.has(model),
    }
  })
})
const activityData = computed(() => ({
  labels: buckets.value,
  datasets: activityLines.value.map((line) => {
    const counts = new Map((snapshot.value?.activity ?? []).filter((point) => point.model === line.model).map((point) => [point.bucket, point.requests]))
    const dim = highlightedModels.value.size > 0 && !line.active
    return {
      label: line.label,
      data: buckets.value.map((bucket) => counts.get(bucket) ?? 0),
      agStyled: true,
      borderColor: dim ? `${line.colour}55` : line.colour,
      backgroundColor: line.colour,
      borderDash: line.dash,
      borderWidth: line.active ? 2.5 : 1.5,
      pointRadius: 0,
      pointHoverRadius: 3,
      tension: 0.2,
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
  plugins: { legend: { display: false } },
  scales: {
    x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, callback(this: { getLabelForValue(v: number): string }, value: string | number) { return this.getLabelForValue(Number(value)).replace(/^\d{4}-/, '') } } },
    y: { beginAtZero: true, ticks: { precision: 0, maxTicksLimit: 5 } },
  },
}))

const formatInteger = (value: number) => Math.round(value).toLocaleString()
function formatMeasure(value: number) {
  if (measure.value === 'actual_cost') return `¥${cnyNumber(value, 2)}`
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
function subline(row: PerformanceRow) {
  const rate = row.group.output_rate
  const ttft = row.group.first_token
  const samples = rate.samples ? t('admin.usage.study.samples', { count: rate.samples }) : t('admin.usage.study.noRate')
  const first = ttft.p50_ms != null ? t('admin.usage.study.ttft', { value: (ttft.p50_ms / 1000).toFixed(2), count: ttft.samples }) : t('admin.usage.study.noTtft')
  return `${samples} · ${first}`
}
function drill() {
  const row = focused.value
  if (!row) return
  emit('drill', { model: props.modelSource === 'requested' ? row.model || undefined : undefined, userId: row.userId ?? undefined, userName: row.userName })
}
defineExpose({ reload: load, groupKey })
</script>
