<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import { useId, computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import OpsMeter, { type MeterTone } from './OpsMeter.vue'
import { adminAPI } from '@/api'
import { opsAPI, type OpsDashboardOverview, type OpsMetricThresholds, type OpsRealtimeTrafficSummary } from '@/api/admin/ops'
import type { OpsRequestDetailsPreset } from './OpsRequestDetailsModal.vue'
import { useAdminSettingsStore } from '@/stores'
import { formatDateTimeLocalInput, formatNumber } from '@/utils/format'
import { formatMemorySizeMB } from '../utils/opsFormatters'

const fieldId = useId()

type RealtimeWindow = '1min' | '5min' | '30min' | '1h'

interface Props {
  overview?: OpsDashboardOverview | null
  platform: string
  groupId: number | null
  timeRange: string
  queryMode: string
  loading: boolean
  lastUpdated: Date | null
  thresholds?: OpsMetricThresholds | null // 阈值配置
  autoRefreshEnabled?: boolean
  autoRefreshCountdown?: number
  /** The automatic interval, so the refresh button's line can show how much of it is left. */
  autoRefreshIntervalSeconds?: number
  fullscreen?: boolean
  customStartTime?: string | null
  customEndTime?: string | null
}

interface Emits {
  (e: 'update:platform', value: string): void
  (e: 'update:group', value: number | null): void
  (e: 'update:timeRange', value: string): void
  (e: 'update:queryMode', value: string): void
  (e: 'update:customTimeRange', startTime: string, endTime: string): void
  (e: 'refresh'): void
  (e: 'openRequestDetails', preset?: OpsRequestDetailsPreset): void
  (e: 'openErrorDetails', kind: 'request' | 'upstream'): void
  (e: 'openSettings'): void
  (e: 'openAlertRules'): void
  (e: 'enterFullscreen'): void
  (e: 'exitFullscreen'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const adminSettingsStore = useAdminSettingsStore()

const realtimeWindow = ref<RealtimeWindow>('1min')
const diagnosisOpen = ref(false)

const overview = computed(() => props.overview ?? null)
const systemMetrics = computed(() => overview.value?.system_metrics ?? null)

const REALTIME_WINDOW_MINUTES: Record<RealtimeWindow, number> = {
  '1min': 1,
  '5min': 5,
  '30min': 30,
  '1h': 60
}

const TOOLBAR_RANGE_MINUTES: Record<string, number> = {
  '5m': 5,
  '30m': 30,
  '1h': 60,
  '6h': 6 * 60,
  '24h': 24 * 60
}

const availableRealtimeWindows = computed(() => {
  const toolbarMinutes = TOOLBAR_RANGE_MINUTES[props.timeRange] ?? 60
  return (['1min', '5min', '30min', '1h'] as const).filter((w) => REALTIME_WINDOW_MINUTES[w] <= toolbarMinutes)
})

watch(
  () => props.timeRange,
  () => {
    // The realtime window must be inside the toolbar window; reset to keep UX predictable.
    realtimeWindow.value = '1min'
    // Keep realtime traffic consistent with toolbar changes even when the window is already 1min.
    loadRealtimeTrafficSummary()
  }
)

// --- Filters ---

const showCustomTimeRangeDialog = ref(false)
const customStartTimeInput = ref('')
const customEndTimeInput = ref('')

function formatCustomTimeRangeLabel(startTime: string, endTime: string): string {
  const start = new Date(startTime)
  const end = new Date(endTime)
  const formatDate = (d: Date) => {
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hour = String(d.getHours()).padStart(2, '0')
    const minute = String(d.getMinutes()).padStart(2, '0')
    return `${month}-${day} ${hour}:${minute}`
  }
  return `${formatDate(start)} ~ ${formatDate(end)}`
}

const groups = ref<Array<{ id: number; name: string; platform: string }>>([])

const platformOptions = computed(() => [
  { value: '', label: t('common.all') },
  ...CONCRETE_PLATFORM_OPTIONS
])

const timeRangeOptions = computed(() => [
  { value: '5m', label: t('admin.ops.timeRange.5m') },
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '6h', label: t('admin.ops.timeRange.6h') },
  { value: '24h', label: t('admin.ops.timeRange.24h') },
  {
    value: 'custom',
    label: props.timeRange === 'custom' && props.customStartTime && props.customEndTime
      ? `${t('admin.ops.timeRange.custom')} (${formatCustomTimeRangeLabel(props.customStartTime, props.customEndTime)})`
      : t('admin.ops.timeRange.custom')
  }
])

const queryModeOptions = computed(() => [
  { value: 'auto', label: t('admin.ops.queryMode.auto') },
  { value: 'raw', label: t('admin.ops.queryMode.raw') },
  { value: 'preagg', label: t('admin.ops.queryMode.preagg') }
])

const groupOptions = computed(() => {
  const filtered = props.platform ? groups.value.filter((g) => g.platform === props.platform) : groups.value
  return [{ value: null, label: t('common.all') }, ...filtered.map((g) => ({ value: g.id, label: g.name }))]
})

watch(
  () => props.platform,
  (newPlatform) => {
    if (!newPlatform) return
    const currentGroup = groups.value.find((g) => g.id === props.groupId)
    if (currentGroup && currentGroup.platform !== newPlatform) {
      emit('update:group', null)
    }
  }
)

onMounted(async () => {
  try {
    const list = await adminAPI.groups.getAll()
    groups.value = list.map((g) => ({ id: g.id, name: g.name, platform: g.platform }))
  } catch (e) {
    console.error('[OpsDashboardHeader] Failed to load groups', e)
    groups.value = []
  }
})

function handlePlatformChange(val: string | number | boolean | null) {
  emit('update:platform', String(val || ''))
}

function handleGroupChange(val: string | number | boolean | null) {
  if (val === null || val === '' || typeof val === 'boolean') {
    emit('update:group', null)
    return
  }
  const id = typeof val === 'number' ? val : Number.parseInt(String(val), 10)
  emit('update:group', Number.isFinite(id) && id > 0 ? id : null)
}

function handleTimeRangeChange(val: string | number | boolean | null) {
  const newValue = String(val || '1h')
  if (newValue === 'custom') {
    // 初始化为最近1小时
    const now = new Date()
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)
    customStartTimeInput.value = formatDateTimeLocalInput(oneHourAgo.getTime() / 1000)
    customEndTimeInput.value = formatDateTimeLocalInput(now.getTime() / 1000)
    showCustomTimeRangeDialog.value = true
  } else {
    emit('update:timeRange', newValue)
  }
}

function handleCustomTimeRangeConfirm() {
  if (!customStartTimeInput.value || !customEndTimeInput.value) return
  const startTime = new Date(customStartTimeInput.value).toISOString()
  const endTime = new Date(customEndTimeInput.value).toISOString()
  // Emit custom time range first so the parent can build correct API params
  // when it reacts to timeRange switching to "custom".
  emit('update:customTimeRange', startTime, endTime)
  emit('update:timeRange', 'custom')
  showCustomTimeRangeDialog.value = false
}

function handleCustomTimeRangeCancel() {
  showCustomTimeRangeDialog.value = false
  // 如果当前不是 custom，不需要做任何事
  // 如果当前是 custom，保持不变
}

function handleQueryModeChange(val: string | number | boolean | null) {
  emit('update:queryMode', String(val || 'auto'))
}

function openDetails(preset?: OpsRequestDetailsPreset) {
  emit('openRequestDetails', preset)
}

function openErrorDetails(kind: 'request' | 'upstream') {
  emit('openErrorDetails', kind)
}

// --- Threshold checking helpers ---
type ThresholdLevel = 'normal' | 'warning' | 'critical'

function getSLAThresholdLevel(slaPercent: number | null): ThresholdLevel {
  if (slaPercent == null) return 'normal'
  const threshold = props.thresholds?.sla_percent_min
  if (threshold == null) return 'normal'

  // SLA is "higher is better":
  // - below threshold => critical
  // - within +0.1% buffer => warning
  const warningBuffer = 0.1

  if (slaPercent < threshold) return 'critical'
  if (slaPercent < threshold + warningBuffer) return 'warning'
  return 'normal'
}

function getTTFTThresholdLevel(ttftMs: number | null): ThresholdLevel {
  if (ttftMs == null) return 'normal'
  const threshold = props.thresholds?.ttft_p99_ms_max
  if (threshold == null) return 'normal'
  if (ttftMs >= threshold) return 'critical'
  if (ttftMs >= threshold * 0.8) return 'warning'
  return 'normal'
}

function getRequestErrorRateThresholdLevel(errorRatePercent: number | null): ThresholdLevel {
  if (errorRatePercent == null) return 'normal'
  const threshold = props.thresholds?.request_error_rate_percent_max
  if (threshold == null) return 'normal'
  if (errorRatePercent >= threshold) return 'critical'
  if (errorRatePercent >= threshold * 0.8) return 'warning'
  return 'normal'
}

function getUpstreamErrorRateThresholdLevel(upstreamErrorRatePercent: number | null): ThresholdLevel {
  if (upstreamErrorRatePercent == null) return 'normal'
  const threshold = props.thresholds?.upstream_error_rate_percent_max
  if (threshold == null) return 'normal'
  if (upstreamErrorRatePercent >= threshold) return 'critical'
  if (upstreamErrorRatePercent >= threshold * 0.8) return 'warning'
  return 'normal'
}

function getThresholdColorClass(level: ThresholdLevel): string {
  switch (level) {
    case 'critical':
      return 'text-red-600 dark:text-red-400'
    case 'warning':
      return 'text-yellow-600 dark:text-yellow-400'
    default:
      return 'text-green-600 dark:text-green-400'
  }
}

// --- Meters: every reading is a horizontal bar on one scale (owner, 5 December 2026) ---

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

// A scale end rounded up to 1, 2, 2.5 or 5 times a power of ten, so its label reads as a plain number.
function niceCeil(value: number): number {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value - 1e-9) ?? 10
  return step * power
}

const trimNumber = (value: number) => String(Number(value.toFixed(3)))
const groupedNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const groupedRate = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const formatMs = (value: number | null | undefined) => (isFiniteNumber(value) ? groupedNumber.format(Math.round(value)) : '—')
// Rates keep one decimal below 100 (0.1 QPS matters); above it the decimal is noise and only widens the column.
const formatRate = (value: number | null | undefined) => {
  if (!isFiniteNumber(value)) return '—'
  return Math.abs(value) >= 100 ? groupedNumber.format(Math.round(value)) : groupedRate.format(value)
}
// Some labels carry their own colon from the old "label: value" rows; captions above a value drop it.
const bareLabel = (label: string) => label.replace(/[:：]\s*$/, '')

// A threshold that is not configured leaves the bar in the neutral ink, never in the "good" colour.
function toneOf(level: ThresholdLevel, configured: boolean): MeterTone {
  if (!configured) return 'neutral'
  if (level === 'critical') return 'crit'
  if (level === 'warning') return 'warn'
  return 'good'
}

interface GaugeState {
  icon: 'exclamationTriangle' | 'xCircle'
  label: string
}

interface Gauge {
  value: number
  tone: MeterTone
  text: string
  ticks: number[]
  scale: Array<{ at: number; label: string }>
  state: GaugeState | null
}

// Scale labels: both ends, and the threshold label at its tick. An end label that the threshold label would run
// into gives way to it.
function gaugeScale(start: string, end: string, tick: { at: number; label: string } | null) {
  const marks = [{ at: 0, label: start }, { at: 100, label: end }].filter((mark) => tick == null || Math.abs(mark.at - tick.at) >= 18)
  return tick == null ? marks : [...marks, tick].sort((a, b) => a.at - b.at)
}

// SLA: the scale starts at the highest of 99.9, 99, 95 and 90 that leaves both the reading and the target on it.
const slaGauge = computed<Gauge>(() => {
  const sla = slaPercent.value
  const target = props.thresholds?.sla_percent_min ?? null
  const low = Math.min(sla ?? 100, target ?? 100)
  const floor = [99.9, 99, 95, 90].find((candidate) => candidate < low) ?? 0
  const at = (value: number) => clampPercent(((value - floor) / (100 - floor)) * 100)
  const tick = target == null ? null : { at: at(target), label: t('admin.ops.metricGauge.target', { value: `${trimNumber(target)}%` }) }
  const tone: MeterTone = sla == null ? 'unknown' : toneOf(getSLAThresholdLevel(sla), target != null)
  return {
    value: sla == null ? 0 : at(sla),
    tone,
    text: sla == null ? '—' : `${sla.toFixed(3)}%`,
    ticks: tick == null ? [] : [tick.at],
    scale: gaugeScale(`${trimNumber(floor)}%`, '100%', tick),
    state: gaugeState(tone, true)
  }
})

// Error rates: the scale runs to twice the limit (the limit tick sits in the middle) or past the reading.
function errorGauge(rate: number | null, limit: number | null | undefined, level: ThresholdLevel): Gauge {
  const configured = limit != null && limit > 0
  const reach = (rate ?? 0) * 1.25
  const top = configured && reach <= limit * 2 ? limit * 2 : niceCeil(Math.max(configured ? limit * 2 : 1, reach))
  const at = (value: number) => clampPercent((value / top) * 100)
  const tick = configured ? { at: at(limit), label: t('admin.ops.metricGauge.limit', { value: `${trimNumber(limit)}%` }) } : null
  const tone: MeterTone = rate == null ? 'unknown' : toneOf(level, configured)
  return {
    value: rate == null ? 0 : at(rate),
    tone,
    text: rate == null ? '—' : `${rate.toFixed(2)}%`,
    ticks: tick == null ? [] : [tick.at],
    scale: gaugeScale('0%', `${trimNumber(top)}%`, tick),
    state: gaugeState(tone, false)
  }
}

const requestErrorGauge = computed(() => errorGauge(errorRatePercent.value, props.thresholds?.request_error_rate_percent_max, getRequestErrorRateThresholdLevel(errorRatePercent.value)))
const upstreamErrorGauge = computed(() => errorGauge(upstreamErrorRatePercent.value, props.thresholds?.upstream_error_rate_percent_max, getUpstreamErrorRateThresholdLevel(upstreamErrorRatePercent.value)))

// A state word with its icon for a gauge that is near or past its threshold; nothing while it is within it.
function gaugeState(tone: MeterTone, higherIsBetter: boolean): GaugeState | null {
  if (tone === 'warn') return { icon: 'exclamationTriangle', label: t(higherIsBetter ? 'admin.ops.metricGauge.nearTarget' : 'admin.ops.metricGauge.nearLimit') }
  if (tone === 'crit') return { icon: 'xCircle', label: t(higherIsBetter ? 'admin.ops.metricGauge.belowTarget' : 'admin.ops.metricGauge.overLimit') }
  return null
}

interface LadderRow {
  key: string
  label: string
  text: string
  share: number
  tone: MeterTone
}

interface Ladder {
  rows: LadderRow[]
  ticks: number[]
}

// Percentile ladders: one bar per percentile on one scale, so the tail reads as the bars grow. A limit within reach
// (up to φ times the longest bar) shows as a tick; the scale runs a tenth past it, so the tick never sits on the frame.
function buildLadder(
  entries: Array<{ key: string; label: string; value: number | null | undefined; tone?: MeterTone }>,
  format: (value: number | null | undefined) => string,
  limit?: number | null
): Ladder {
  const values = entries.map((entry) => (isFiniteNumber(entry.value) ? entry.value : null))
  const peak = Math.max(0, ...values.filter((value): value is number => value != null))
  const limitShown = isFiniteNumber(limit) && limit > 0 && peak > 0 && limit <= peak * 1.618
  const top = limitShown ? Math.max(peak, limit * 1.1) : peak
  return {
    rows: entries.map((entry, index) => {
      const value = values[index]
      return {
        key: entry.key,
        label: entry.label,
        text: format(value),
        share: value != null && top > 0 ? clampPercent((value / top) * 100) : 0,
        tone: value == null ? 'unknown' : entry.tone ?? 'neutral'
      }
    }),
    ticks: limitShown ? [Math.round(clampPercent((limit / top) * 100) * 10) / 10] : []
  }
}

// TTFT rows take the warning or alert colour only when they pass the configured limit; others stay neutral.
function ttftTone(value: number | null | undefined): MeterTone {
  if (!isFiniteNumber(value) || props.thresholds?.ttft_p99_ms_max == null) return 'neutral'
  const level = getTTFTThresholdLevel(value)
  return level === 'critical' ? 'crit' : level === 'warning' ? 'warn' : 'neutral'
}

// --- Realtime / Overview labels ---

const totalRequestsLabel = computed(() => formatNumber(overview.value?.request_count_total ?? 0))
const totalTokensLabel = computed(() => formatNumber(overview.value?.token_consumed ?? 0))

const realtimeTrafficSummary = ref<OpsRealtimeTrafficSummary | null>(null)
const realtimeTrafficLoading = ref(false)

function makeZeroRealtimeTrafficSummary(): OpsRealtimeTrafficSummary {
  const now = new Date().toISOString()
  return {
    window: realtimeWindow.value,
    start_time: now,
    end_time: now,
    platform: props.platform,
    group_id: props.groupId,
    qps: { current: 0, peak: 0, avg: 0 },
    tps: { current: 0, peak: 0, avg: 0 }
  }
}

async function loadRealtimeTrafficSummary() {
  if (realtimeTrafficLoading.value) return
  if (!adminSettingsStore.opsRealtimeMonitoringEnabled) {
    realtimeTrafficSummary.value = makeZeroRealtimeTrafficSummary()
    return
  }
  realtimeTrafficLoading.value = true
  try {
    const res = await opsAPI.getRealtimeTrafficSummary(realtimeWindow.value, props.platform, props.groupId)
    if (res && res.enabled === false) {
      adminSettingsStore.setOpsRealtimeMonitoringEnabledLocal(false)
    }
    realtimeTrafficSummary.value = res?.summary ?? null
  } catch (err) {
    console.error('[OpsDashboardHeader] Failed to load realtime traffic summary', err)
    realtimeTrafficSummary.value = null
  } finally {
    realtimeTrafficLoading.value = false
  }
}

watch(
  () => [realtimeWindow.value, props.platform, props.groupId] as const,
  () => {
    loadRealtimeTrafficSummary()
  },
  { immediate: true }
)

watch(
  () => adminSettingsStore.opsRealtimeMonitoringEnabled,
  (enabled) => {
    if (!enabled) {
      // Keep UI stable when realtime monitoring is turned off.
      realtimeTrafficSummary.value = makeZeroRealtimeTrafficSummary()
    } else {
      loadRealtimeTrafficSummary()
    }
  },
  { immediate: true }
)

// Realtime traffic refresh follows the parent (OpsDashboard) refresh cadence.
watch(
  () => [props.autoRefreshEnabled, props.autoRefreshCountdown, props.loading] as const,
  ([enabled, countdown, loading]) => {
    if (!enabled) return
    if (loading) return
    // Treat countdown reset (or reaching 0) as a refresh boundary.
    if (countdown === 0) {
      loadRealtimeTrafficSummary()
    }
  }
)

// no-op: parent controls refresh cadence

const displayRealTimeQps = computed(() => {
  const v = realtimeTrafficSummary.value?.qps?.current
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
})

const displayRealTimeTps = computed(() => {
  const v = realtimeTrafficSummary.value?.tps?.current
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
})

// Realtime traffic as a small table: QPS and TPS against now, peak and average for the chosen window.
const realtimeRows = computed(() => {
  const summary = realtimeTrafficSummary.value
  return [
    { key: 'qps', label: 'QPS', now: formatRate(displayRealTimeQps.value), peak: formatRate(summary?.qps?.peak), avg: formatRate(summary?.qps?.avg) },
    { key: 'tps', label: bareLabel(t('admin.ops.tps')), now: formatRate(displayRealTimeTps.value), peak: formatRate(summary?.tps?.peak), avg: formatRate(summary?.tps?.avg) }
  ]
})

const qpsAvgLabel = computed(() => formatRate(overview.value?.qps?.avg))
const tpsAvgLabel = computed(() => formatRate(overview.value?.tps?.avg))

const slaPercent = computed(() => {
  const v = overview.value?.sla
  if (typeof v !== 'number') return null
  if ((overview.value?.request_count_sla ?? 0) <= 0) return null
  return v * 100
})

const errorRatePercent = computed(() => {
  const v = overview.value?.error_rate
  if (typeof v !== 'number') return null
  return v * 100
})

const upstreamErrorRatePercent = computed(() => {
  const v = overview.value?.upstream_error_rate
  if (typeof v !== 'number') return null
  return v * 100
})

const durationP99Ms = computed(() => overview.value?.duration?.p99_ms ?? null)
const durationP95Ms = computed(() => overview.value?.duration?.p95_ms ?? null)
const durationP90Ms = computed(() => overview.value?.duration?.p90_ms ?? null)
const durationP50Ms = computed(() => overview.value?.duration?.p50_ms ?? null)
const durationAvgMs = computed(() => overview.value?.duration?.avg_ms ?? null)
const durationMaxMs = computed(() => overview.value?.duration?.max_ms ?? null)

const ttftP99Ms = computed(() => overview.value?.ttft?.p99_ms ?? null)
const ttftP95Ms = computed(() => overview.value?.ttft?.p95_ms ?? null)
const ttftP90Ms = computed(() => overview.value?.ttft?.p90_ms ?? null)
const ttftP50Ms = computed(() => overview.value?.ttft?.p50_ms ?? null)
const ttftAvgMs = computed(() => overview.value?.ttft?.avg_ms ?? null)
const ttftMaxMs = computed(() => overview.value?.ttft?.max_ms ?? null)

// Same TTFT P90 band as the backend health score (full marks up to 5s, zero at 20s).
const TTFT_P90_WARN_MS = 5000
// The gateway's own pre-upstream time is normally tens of milliseconds.
const GATEWAY_OVERHEAD_P90_WARN_MS = 300

const gatewayOverhead = computed(() => overview.value?.gateway_overhead ?? null)
const gatewayOverheadP90Ms = computed(() => gatewayOverhead.value?.p90_ms ?? null)
// Client upload time is shown for the edge/tunnel but never raises the gateway warning.
const gatewayUploadP90Ms = computed(() => gatewayOverhead.value?.upload_p90_ms ?? null)
const gatewayOverheadLevel = computed<ThresholdLevel>(() => {
  const p90 = gatewayOverheadP90Ms.value
  return p90 != null && p90 > GATEWAY_OVERHEAD_P90_WARN_MS ? 'warning' : 'normal'
})

const durationLadder = computed(() => buildLadder([
  { key: 'p50', label: 'P50', value: durationP50Ms.value },
  { key: 'p90', label: 'P90', value: durationP90Ms.value },
  { key: 'p95', label: 'P95', value: durationP95Ms.value },
  { key: 'p99', label: 'P99', value: durationP99Ms.value }
], formatMs))

const ttftLimitMs = computed(() => props.thresholds?.ttft_p99_ms_max ?? null)
const ttftLadder = computed(() => buildLadder([
  { key: 'p50', label: 'P50', value: ttftP50Ms.value, tone: ttftTone(ttftP50Ms.value) },
  { key: 'p90', label: 'P90', value: ttftP90Ms.value, tone: ttftTone(ttftP90Ms.value) },
  { key: 'p95', label: 'P95', value: ttftP95Ms.value, tone: ttftTone(ttftP95Ms.value) },
  { key: 'p99', label: 'P99', value: ttftP99Ms.value, tone: ttftTone(ttftP99Ms.value) }
], formatMs, ttftLimitMs.value))
const ttftHeadlineState = computed(() => gaugeState(ttftTone(ttftP99Ms.value), false))

// Per-request output speed, slowest first: P5 and P10 are the slow tail, so they sit at the top of the ladder.
const outputTpsLadder = computed(() => {
  const tps = overview.value?.output_tps
  return buildLadder([
    { key: 'p5', label: 'P5', value: tps?.p5 },
    { key: 'p10', label: 'P10', value: tps?.p10 },
    { key: 'p50', label: 'P50', value: tps?.p50 },
    { key: 'avg', label: t('admin.ops.avg'), value: tps?.avg }
  ], (value) => (isFiniteNumber(value) ? value.toFixed(1) : '—'))
})

// --- Health Score & Diagnosis (primary) ---

const isSystemIdle = computed(() => {
  const ov = overview.value
  if (!ov) return true
  const qps = ov.qps?.current
  const errorRate = ov.error_rate ?? 0
  return (qps ?? 0) === 0 && errorRate === 0
})

const healthScoreValue = computed<number | null>(() => {
  const v = overview.value?.health_score
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

// The score on one 0–100 bar read left to right (owner, 5 December 2026: "a colour-reflective health bar from 0 to
// 100 … instead of reading a small square or a circle"). The bands match the backend's reading of the score and the
// diagnosis below: under 60 is critical, under 90 needs attention.
type HealthLevel = 'idle' | 'unknown' | 'good' | 'warn' | 'crit'
const HEALTH_CRIT_BELOW = 60
const HEALTH_WARN_BELOW = 90
const healthTicks = [HEALTH_CRIT_BELOW, HEALTH_WARN_BELOW]
const healthScale = [0, HEALTH_CRIT_BELOW, HEALTH_WARN_BELOW, 100].map((at) => ({ at, label: String(at) }))
// What each range of the bar means, in words under its scale (owner, 5 December: the coloured strip that showed the
// ranges leaked colour past the reading). Ink only; the range the score is in is bold. Only the fill is coloured.
const healthRanges = computed(() => [
  { level: 'crit' as const, label: t('admin.ops.healthMeter.critical'), span: `0–${HEALTH_CRIT_BELOW - 1}` },
  { level: 'warn' as const, label: t('admin.ops.riskyStatus'), span: `${HEALTH_CRIT_BELOW}–${HEALTH_WARN_BELOW - 1}` },
  { level: 'good' as const, label: t('admin.ops.healthyStatus'), span: `${HEALTH_WARN_BELOW}–100` }
])

const healthLevel = computed<HealthLevel>(() => {
  if (isSystemIdle.value) return 'idle'
  const score = healthScoreValue.value
  if (score == null) return 'unknown'
  if (score >= HEALTH_WARN_BELOW) return 'good'
  if (score >= HEALTH_CRIT_BELOW) return 'warn'
  return 'crit'
})

// Idle traffic scores 100 by design; the bar stays empty then rather than claiming full health.
const healthHasScore = computed(() => healthLevel.value !== 'idle' && healthLevel.value !== 'unknown')
const healthMeterValue = computed(() => (healthHasScore.value ? clampPercent(healthScoreValue.value ?? 0) : 0))
const healthFigure = computed(() => (healthHasScore.value ? String(Math.round(healthMeterValue.value)) : '—'))
const healthTone = computed<MeterTone>(() => {
  switch (healthLevel.value) {
    case 'good':
    case 'warn':
    case 'crit':
      return healthLevel.value
    default:
      return 'unknown'
  }
})

const healthStateLabel = computed(() => {
  switch (healthLevel.value) {
    case 'idle':
      return t('admin.ops.idleStatus')
    case 'unknown':
      return t('admin.ops.healthMeter.unknown')
    case 'good':
      return t('admin.ops.healthyStatus')
    case 'warn':
      return t('admin.ops.riskyStatus')
    default:
      return t('admin.ops.healthMeter.critical')
  }
})

// What the score is made of, under the bar (owner, 5 December: the space under the health bar was "too blank"). The
// backend's own formula (backend/internal/service/ops_health_score.go), recomputed from the readings on this page:
// business 70% (client-visible error rate, TTFT P90) and infrastructure 30% (storage 40%, CPU and memory 30%,
// background jobs 30% of it). Each part is its own 0–100 score; the weight says how much of the total it carries.
interface HealthPart {
  key: 'errors' | 'ttft' | 'storage' | 'compute' | 'jobs'
  label: string
  weight: number
  score: number
  tone: MeterTone
  detail: string
}
/** 100 at or below `good`, 0 at or beyond `bad`, linear between (the backend's shape for every part). */
function partScore(value: number, good: number, bad: number): number {
  if (value <= good) return 100
  if (value >= bad) return 0
  return ((bad - value) / (bad - good)) * 100
}
function partTone(score: number): MeterTone {
  if (score >= HEALTH_WARN_BELOW) return 'good'
  if (score >= HEALTH_CRIT_BELOW) return 'warn'
  return 'crit'
}
const healthParts = computed<HealthPart[]>(() => {
  const ov = overview.value
  if (!ov || !healthHasScore.value) return []
  const errorPct = clampPercent((ov.error_rate ?? 0) * 100)
  const p90 = ov.ttft?.p90_ms
  const sm = ov.system_metrics
  const cpu = sm?.cpu_usage_percent
  const mem = sm?.memory_usage_percent
  const cpuScore = isFiniteNumber(cpu) ? partScore(cpu, 80, 100) : 100
  const memScore = isFiniteNumber(mem) ? partScore(mem, 85, 100) : 100
  const jobsTotal = jobHeartbeats.value.length
  const storage = sm?.db_ok === false ? 0 : sm?.redis_ok === false ? 50 : 100
  const parts: Array<Omit<HealthPart, 'tone'>> = [
    { key: 'errors', label: t('admin.ops.healthParts.errors'), weight: 35, score: partScore(errorPct, 1, 10), detail: t('admin.ops.healthParts.errorRate', { value: `${trimNumber(errorPct)}%` }) },
    {
      key: 'ttft',
      label: t('admin.ops.healthParts.ttft'),
      weight: 35,
      score: isFiniteNumber(p90) ? partScore(p90, 5000, 20000) : 100,
      detail: isFiniteNumber(p90) ? t('admin.ops.healthParts.ttftP90', { value: `${formatMs(p90)} ms` }) : t('admin.ops.noData')
    },
    {
      key: 'storage',
      label: t('admin.ops.healthParts.storage'),
      weight: 12,
      score: storage,
      detail: sm?.db_ok === false ? t('admin.ops.healthParts.dbDown') : sm?.redis_ok === false ? t('admin.ops.healthParts.redisDown') : t('admin.ops.healthParts.storageOk')
    },
    {
      key: 'compute',
      label: t('admin.ops.healthParts.compute'),
      weight: 9,
      score: (cpuScore + memScore) / 2,
      detail: t('admin.ops.healthParts.computeDetail', { cpu: isFiniteNumber(cpu) ? `${cpu.toFixed(1)}%` : '—', mem: isFiniteNumber(mem) ? `${mem.toFixed(1)}%` : '—' })
    },
    {
      key: 'jobs',
      label: t('admin.ops.healthParts.jobs'),
      weight: 9,
      score: jobsTotal && jobsWarnCount.value ? (1 - jobsWarnCount.value / jobsTotal) * 100 : 100,
      detail: jobsTotal ? t('admin.ops.healthParts.jobsDetail', { failed: jobsWarnCount.value, total: jobsTotal }) : t('admin.ops.noData')
    }
  ]
  return parts.map((part) => ({ ...part, score: clampPercent(part.score), tone: partTone(part.score) }))
})

const HEALTH_ICONS = {
  idle: 'infoCircle',
  unknown: 'infoCircle',
  good: 'checkCircle',
  warn: 'exclamationTriangle',
  crit: 'xCircle'
} as const
const healthIcon = computed(() => HEALTH_ICONS[healthLevel.value])
const healthValueText = computed(() => `${healthFigure.value} / 100 · ${healthStateLabel.value}`)

interface DiagnosisItem {
  type: 'critical' | 'warning' | 'info'
  message: string
  impact: string
  action?: string
}

const diagnosisReport = computed<DiagnosisItem[]>(() => {
  const ov = overview.value
  if (!ov) return []

  const report: DiagnosisItem[] = []

  if (isSystemIdle.value) {
    report.push({
      type: 'info',
      message: t('admin.ops.diagnosis.idle'),
      impact: t('admin.ops.diagnosis.idleImpact')
    })
    return report
  }

  // Resource diagnostics (highest priority)
  const sm = ov.system_metrics
  if (sm) {
    if (sm.db_ok === false) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.dbDown'),
        impact: t('admin.ops.diagnosis.dbDownImpact'),
        action: t('admin.ops.diagnosis.dbDownAction')
      })
    }
    if (sm.redis_ok === false) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.redisDown'),
        impact: t('admin.ops.diagnosis.redisDownImpact'),
        action: t('admin.ops.diagnosis.redisDownAction')
      })
    }

    const cpuPct = sm.cpu_usage_percent ?? 0
    if (cpuPct > 90) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.cpuCritical', { usage: cpuPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.cpuCriticalImpact'),
        action: t('admin.ops.diagnosis.cpuCriticalAction')
      })
    } else if (cpuPct > 80) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.cpuHigh', { usage: cpuPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.cpuHighImpact'),
        action: t('admin.ops.diagnosis.cpuHighAction')
      })
    }

    const memPct = sm.memory_usage_percent ?? 0
    if (memPct > 90) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.memoryCritical', { usage: memPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.memoryCriticalImpact'),
        action: t('admin.ops.diagnosis.memoryCriticalAction')
      })
    } else if (memPct > 85) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.memoryHigh', { usage: memPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.memoryHighImpact'),
        action: t('admin.ops.diagnosis.memoryHighAction')
      })
    }
  }

  const ttftP90 = ov.ttft?.p90_ms ?? 0
  if (ttftP90 > TTFT_P90_WARN_MS) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.ttftHigh', { ttft: ttftP90.toFixed(0) }),
      impact: t('admin.ops.diagnosis.ttftHighImpact'),
      action: t('admin.ops.diagnosis.ttftHighAction')
    })
  }

  const overhead = ov.gateway_overhead
  if (overhead?.p90_ms != null && overhead.p90_ms > GATEWAY_OVERHEAD_P90_WARN_MS) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.gatewayOverheadHigh', { ms: overhead.p90_ms.toFixed(0) }),
      impact: t('admin.ops.diagnosis.gatewayOverheadHighImpact'),
      action: t('admin.ops.diagnosis.gatewayOverheadHighAction', {
        processing: overhead.processing_p90_ms != null ? overhead.processing_p90_ms.toFixed(0) : '-',
        routing: overhead.routing_p90_ms != null ? overhead.routing_p90_ms.toFixed(0) : '-'
      })
    })
  }

  // Error rate diagnostics (adjusted thresholds)
  const upstreamRatePct = (ov.upstream_error_rate ?? 0) * 100
  if (upstreamRatePct > 5) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.upstreamCritical', { rate: upstreamRatePct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.upstreamCriticalImpact'),
      action: t('admin.ops.diagnosis.upstreamCriticalAction')
    })
  } else if (upstreamRatePct > 2) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.upstreamHigh', { rate: upstreamRatePct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.upstreamHighImpact'),
      action: t('admin.ops.diagnosis.upstreamHighAction')
    })
  }

  const errorPct = (ov.error_rate ?? 0) * 100
  if (errorPct > 3) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.errorHigh', { rate: errorPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.errorHighImpact'),
      action: t('admin.ops.diagnosis.errorHighAction')
    })
  } else if (errorPct > 0.5) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.errorElevated', { rate: errorPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.errorElevatedImpact'),
      action: t('admin.ops.diagnosis.errorElevatedAction')
    })
  }

  // SLA diagnostics
  const slaPct = (ov.sla ?? 0) * 100
  if (slaPct < 90) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.slaCritical', { sla: slaPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.slaCriticalImpact'),
      action: t('admin.ops.diagnosis.slaCriticalAction')
    })
  } else if (slaPct < 98) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.slaLow', { sla: slaPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.slaLowImpact'),
      action: t('admin.ops.diagnosis.slaLowAction')
    })
  }

  // Health score diagnostics (lowest priority)
  if (healthScoreValue.value != null) {
    if (healthScoreValue.value < 60) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.healthCritical', { score: healthScoreValue.value }),
        impact: t('admin.ops.diagnosis.healthCriticalImpact'),
        action: t('admin.ops.diagnosis.healthCriticalAction')
      })
    } else if (healthScoreValue.value < 90) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.healthLow', { score: healthScoreValue.value }),
        impact: t('admin.ops.diagnosis.healthLowImpact'),
        action: t('admin.ops.diagnosis.healthLowAction')
      })
    }
  }

  if (report.length === 0) {
    report.push({
      type: 'info',
      message: t('admin.ops.diagnosis.healthy'),
      impact: t('admin.ops.diagnosis.healthyImpact')
    })
  }

  return report
})

// Beside the bar: the first findings in priority order (the report lists resources first, the score itself last), so
// the band says why the score is what it is; the full report with its actions opens below.
// Four findings beside the score and its breakdown keep the two columns of the band about the same height.
const DIAGNOSIS_SUMMARY_LIMIT = 4

// With little to fix, the findings column says what to watch next: the readings closest to their configured limits,
// as the share of the way there (SLA: the share of its error budget used). Only readings with a limit are ranked.
interface WatchItem { key: string; label: string; text: string; used: number; tone: MeterTone }
const watchNext = computed<WatchItem[]>(() => {
  const thresholds = props.thresholds
  const items: WatchItem[] = []
  const add = (key: string, label: string, text: string, used: number) => {
    if (!Number.isFinite(used)) return
    items.push({ key, label, text, used: Math.max(0, used), tone: used >= 1 ? 'crit' : used >= 0.8 ? 'warn' : 'good' })
  }
  const sla = slaPercent.value
  const target = thresholds?.sla_percent_min
  if (sla != null && target != null && target < 100) add('sla', t('admin.ops.sla'), t('admin.ops.healthWatch.sla', { value: `${trimNumber(sla)}%`, target: `${trimNumber(target)}%` }), (100 - sla) / (100 - target))
  const errors = errorRatePercent.value
  const errorLimit = thresholds?.request_error_rate_percent_max
  if (errors != null && errorLimit) add('errors', t('admin.ops.requestErrors'), t('admin.ops.healthWatch.errors', { value: `${trimNumber(errors)}%`, limit: `${trimNumber(errorLimit)}%` }), errors / errorLimit)
  const upstream = upstreamErrorRatePercent.value
  const upstreamLimit = thresholds?.upstream_error_rate_percent_max
  if (upstream != null && upstreamLimit) add('upstream', t('admin.ops.upstreamErrors'), t('admin.ops.healthWatch.upstream', { value: `${trimNumber(upstream)}%`, limit: `${trimNumber(upstreamLimit)}%` }), upstream / upstreamLimit)
  const p99 = overview.value?.ttft?.p99_ms
  const ttftLimit = thresholds?.ttft_p99_ms_max
  if (isFiniteNumber(p99) && ttftLimit) add('ttft', 'TTFT P99', t('admin.ops.healthWatch.ttft', { value: `${formatMs(p99)} ms`, limit: `${formatMs(ttftLimit)} ms` }), p99 / ttftLimit)
  const cpu = overview.value?.system_metrics?.cpu_usage_percent
  if (isFiniteNumber(cpu)) add('cpu', 'CPU', t('admin.ops.healthWatch.cpu', { value: `${cpu.toFixed(1)}%` }), cpu / 80)
  const mem = overview.value?.system_metrics?.memory_usage_percent
  if (isFiniteNumber(mem)) add('memory', t('admin.ops.memory'), t('admin.ops.healthWatch.memory', { value: `${mem.toFixed(1)}%` }), mem / 85)
  return items.sort((a, b) => b.used - a.used)
})
const watchShown = computed(() => (diagnosisFindingCount.value >= 3 ? [] : watchNext.value.slice(0, Math.max(0, DIAGNOSIS_SUMMARY_LIMIT - diagnosisSummary.value.length + 2))))
const diagnosisSummary = computed(() => diagnosisReport.value.slice(0, DIAGNOSIS_SUMMARY_LIMIT))
const diagnosisMore = computed(() => Math.max(0, diagnosisReport.value.length - DIAGNOSIS_SUMMARY_LIMIT))
const diagnosisFindingCount = computed(() => diagnosisReport.value.filter((item) => item.type !== 'info').length)
const DIAGNOSIS_ICONS = { critical: 'xCircle', warning: 'exclamationTriangle', info: 'infoCircle' } as const

// --- System health (secondary) ---

function formatTimeShort(ts?: string | null): string {
  if (!ts) return '-'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString()
}

const cpuPercentValue = computed<number | null>(() => {
  const v = systemMetrics.value?.cpu_usage_percent
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const memPercentValue = computed<number | null>(() => {
  const v = systemMetrics.value?.memory_usage_percent
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnActiveValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_active
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnIdleValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_idle
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnWaitingValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_waiting
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnOpenValue = computed<number | null>(() => {
  if (dbConnActiveValue.value == null || dbConnIdleValue.value == null) return null
  return dbConnActiveValue.value + dbConnIdleValue.value
})

const dbMaxOpenConnsValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_max_open_conns
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbUsagePercent = computed<number | null>(() => {
  if (dbConnOpenValue.value == null || dbMaxOpenConnsValue.value == null || dbMaxOpenConnsValue.value <= 0) return null
  return Math.min(100, Math.max(0, (dbConnOpenValue.value / dbMaxOpenConnsValue.value) * 100))
})

const redisConnTotalValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_conn_total
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisConnIdleValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_conn_idle
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisConnActiveValue = computed<number | null>(() => {
  if (redisConnTotalValue.value == null || redisConnIdleValue.value == null) return null
  return Math.max(redisConnTotalValue.value - redisConnIdleValue.value, 0)
})

const redisPoolSizeValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_pool_size
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisUsagePercent = computed<number | null>(() => {
  if (redisConnTotalValue.value == null || redisPoolSizeValue.value == null || redisPoolSizeValue.value <= 0) return null
  return Math.min(100, Math.max(0, (redisConnTotalValue.value / redisPoolSizeValue.value) * 100))
})

const goroutineCountValue = computed<number | null>(() => {
  const v = systemMetrics.value?.goroutine_count
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const goroutinesWarnThreshold = 8_000
const goroutinesCriticalThreshold = 15_000

const goroutineStatus = computed<'ok' | 'warning' | 'critical' | 'unknown'>(() => {
  const n = goroutineCountValue.value
  if (n == null) return 'unknown'
  if (n >= goroutinesCriticalThreshold) return 'critical'
  if (n >= goroutinesWarnThreshold) return 'warning'
  return 'ok'
})

const jobHeartbeats = computed(() => overview.value?.job_heartbeats ?? [])

const jobsWarnCount = computed(() => {
  let warn = 0
  for (const hb of jobHeartbeats.value) {
    if (!hb) continue
    if (hb.last_error_at && (!hb.last_success_at || hb.last_error_at > hb.last_success_at)) warn++
  }
  return warn
})

// The system rows that feed the infrastructure part of the score: one bar each on one scale, with the warning and
// alert lines as ticks, the reading beside it and the detail on the right, so the bars line up and compare.
function usageTone(value: number | null, warnAt: number, critAt: number): MeterTone {
  if (value == null) return 'unknown'
  if (value >= critAt) return 'crit'
  if (value >= warnAt) return 'warn'
  return 'good'
}

function poolReading(ok: boolean | null | undefined, usage: number | null): { value: string; share: number; tone: MeterTone } {
  if (ok === false) return { value: t('admin.ops.systemDown'), share: 100, tone: 'crit' }
  if (usage != null) return { value: `${usage.toFixed(0)}%`, share: usage, tone: usageTone(usage, 70, 90) }
  if (ok === true) return { value: t('admin.ops.ok'), share: 0, tone: 'good' }
  return { value: t('admin.ops.noData'), share: 0, tone: 'unknown' }
}

const dash = (value: number | null | undefined) => (value == null ? '—' : String(value))
const joinNote = (parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' · ')
const GOROUTINE_SCALE = niceCeil(goroutinesCriticalThreshold * 1.25)

interface SystemRow {
  key: 'cpu' | 'memory' | 'db' | 'redis' | 'goroutines' | 'jobs'
  label: string
  help: string
  value: string
  share: number
  tone: MeterTone
  ticks: number[]
  note: string
}

const STATE_ICONS = { warn: 'exclamationTriangle', crit: 'xCircle' } as const
const stateIcon = (tone: MeterTone) => (tone === 'warn' || tone === 'crit' ? STATE_ICONS[tone] : null)

const systemRows = computed(() => {
  const sm = systemMetrics.value
  const warnWord = t('common.warning')
  const critWord = t('common.critical')
  const cpu = cpuPercentValue.value
  const mem = memPercentValue.value
  const goroutines = goroutineCountValue.value
  const goroutineTop = Math.max(GOROUTINE_SCALE, niceCeil((goroutines ?? 0) * 1.1))
  const goroutineTone: MeterTone = goroutineStatus.value === 'ok' ? 'good' : goroutineStatus.value === 'warning' ? 'warn' : goroutineStatus.value === 'critical' ? 'crit' : 'unknown'
  const jobsTotal = jobHeartbeats.value.length
  const jobsOk = jobsTotal - jobsWarnCount.value
  const rows: SystemRow[] = [
    {
      key: 'cpu',
      label: 'CPU',
      help: t('admin.ops.tooltips.cpu'),
      value: cpu == null ? '—' : `${cpu.toFixed(1)}%`,
      share: cpu ?? 0,
      tone: usageTone(cpu, 80, 95),
      ticks: [80, 95],
      note: joinNote([`${warnWord} 80%`, `${critWord} 95%`])
    },
    {
      key: 'memory',
      label: t('admin.ops.memory'),
      help: t('admin.ops.tooltips.memory'),
      value: mem == null ? '—' : `${mem.toFixed(1)}%`,
      share: mem ?? 0,
      tone: usageTone(mem, 85, 95),
      ticks: [85, 95],
      note: sm?.memory_used_mb == null || sm?.memory_total_mb == null
        ? '—'
        : `${formatMemorySizeMB(sm.memory_used_mb)} / ${formatMemorySizeMB(sm.memory_total_mb)}`
    },
    {
      key: 'db',
      label: t('admin.ops.db'),
      help: t('admin.ops.tooltips.db'),
      ...poolReading(sm?.db_ok, dbUsagePercent.value),
      ticks: [70, 90],
      note: joinNote([
        `${t('admin.ops.conns')} ${dash(dbConnOpenValue.value)} / ${dash(dbMaxOpenConnsValue.value)}`,
        `${t('admin.ops.active')} ${dash(dbConnActiveValue.value)}`,
        `${t('admin.ops.idle')} ${dash(dbConnIdleValue.value)}`,
        dbConnWaitingValue.value != null && `${t('admin.ops.waiting')} ${dbConnWaitingValue.value}`
      ])
    },
    {
      key: 'redis',
      label: 'Redis',
      help: t('admin.ops.tooltips.redis'),
      ...poolReading(sm?.redis_ok, redisUsagePercent.value),
      ticks: [70, 90],
      note: joinNote([
        `${t('admin.ops.conns')} ${dash(redisConnTotalValue.value)} / ${dash(redisPoolSizeValue.value)}`,
        redisConnActiveValue.value != null && `${t('admin.ops.active')} ${redisConnActiveValue.value}`,
        redisConnIdleValue.value != null && `${t('admin.ops.idle')} ${redisConnIdleValue.value}`
      ])
    },
    {
      key: 'goroutines',
      label: t('admin.ops.goroutines'),
      help: t('admin.ops.tooltips.goroutines'),
      value: goroutines == null ? '—' : groupedNumber.format(goroutines),
      share: goroutines == null ? 0 : clampPercent((goroutines / goroutineTop) * 100),
      tone: goroutineTone,
      ticks: [goroutinesWarnThreshold, goroutinesCriticalThreshold].map((count) => clampPercent((count / goroutineTop) * 100)),
      note: joinNote([
        `${warnWord} ${groupedNumber.format(goroutinesWarnThreshold)}`,
        `${critWord} ${groupedNumber.format(goroutinesCriticalThreshold)}`,
        sm?.concurrency_queue_depth != null && `${t('admin.ops.queue')} ${sm.concurrency_queue_depth}`
      ])
    },
    {
      key: 'jobs',
      label: t('admin.ops.jobs'),
      help: t('admin.ops.tooltips.jobs'),
      value: jobsTotal ? `${jobsOk} / ${jobsTotal}` : t('admin.ops.noData'),
      share: jobsTotal ? (jobsOk / jobsTotal) * 100 : 0,
      tone: !jobsTotal ? 'unknown' : jobsWarnCount.value ? 'warn' : 'good',
      ticks: [],
      note: joinNote([`${t('common.total')} ${jobsTotal}`, `${warnWord} ${jobsWarnCount.value}`])
    }
  ]
  // A row past its warning or alert line also carries the icon, so its state never rests on colour alone.
  return rows.map((row) => ({ ...row, icon: stateIcon(row.tone) }))
})

const showJobsDetails = ref(false)

function openJobsDetails() {
  showJobsDetails.value = true
}

function handleToolbarRefresh() {
  loadRealtimeTrafficSummary()
  emit('refresh')
}
</script>

<template>
  <div :class="['ag-ops-dashboard-header flex flex-col gap-4 rounded-3xl bg-white shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700', props.fullscreen ? 'p-8' : 'p-0']">
    <!-- Top Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4 dark:border-dark-700">
      <div>
        <h2 v-if="props.fullscreen" class="ag-ops-title text-lg font-medium">{{ t('admin.ops.title') }}</h2>

        <div v-if="!props.fullscreen" class="flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
          <span class="flex items-center gap-1.5" :title="props.loading ? t('admin.ops.loadingText') : t('admin.ops.ready')">
            <span class="relative flex h-2 w-2">
              <span class="relative inline-flex h-2 w-2 rounded-full" :class="props.loading ? 'bg-gray-400' : 'bg-green-500'"></span>
            </span>
            {{ props.loading ? t('admin.ops.loadingText') : t('admin.ops.ready') }}
          </span>

          <span>·</span>
          <span>{{ t('common.refresh') }}: {{ props.lastUpdated ? props.lastUpdated.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\//g, '-') : t('common.unknown') }}</span>

          <template v-if="props.autoRefreshEnabled && props.autoRefreshCountdown !== undefined">
            <span>·</span>
            <span>{{ t('admin.ops.autoRefreshRemaining', { seconds: props.autoRefreshCountdown }) }}</span>
          </template>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <template v-if="!props.fullscreen">
          <Select
            :aria-label="t('admin.ops.errorLog.platform')"
            :model-value="platform"
            :options="platformOptions"
            class="w-full sm:w-[140px]"
            @update:model-value="handlePlatformChange"
          />

          <Select
            :aria-label="t('admin.ops.errorLog.group')"
            :model-value="groupId"
            :options="groupOptions"
            class="w-full sm:w-[160px]"
            @update:model-value="handleGroupChange"
          />

          <div class="mx-1 hidden h-4 w-[1px] bg-gray-200 dark:bg-dark-700 sm:block"></div>

          <Select
            :aria-label="t('admin.ops.systemLogs.timeRange')"
            :model-value="timeRange"
            :options="timeRangeOptions"
            class="relative w-full sm:w-44"
            @update:model-value="handleTimeRangeChange"
          />
        </template>

        <Select
          :aria-label="t('admin.settings.opsMonitoring.queryMode')"
          v-if="false"
          :model-value="queryMode"
          :options="queryModeOptions"
          class="relative w-full sm:w-[170px]"
          @update:model-value="handleQueryModeChange"
        />

        <RefreshButton
          v-if="!props.fullscreen"
          :loading="loading"
          :disabled="loading"
          :countdown="props.autoRefreshEnabled ? (props.autoRefreshCountdown ?? null) : null"
          :interval="props.autoRefreshIntervalSeconds ?? null"
          @refresh="handleToolbarRefresh"
        />

        <div v-if="!props.fullscreen" class="mx-1 hidden h-4 w-[1px] bg-gray-200 dark:bg-dark-700 sm:block"></div>

        <!-- Alert Rules Button (hidden in fullscreen) -->
        <button
          v-if="!props.fullscreen"
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg bg-blue-100 px-3 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50"
          :title="t('admin.ops.alertRules.title')"
          @click="emit('openAlertRules')"
        >
          <Icon name="bell" size="sm" />
          <span class="hidden sm:inline">{{ t('admin.ops.alertRules.manage') }}</span>
        </button>

        <!-- Settings Button (hidden in fullscreen) -->
        <button
          v-if="!props.fullscreen"
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg bg-gray-100 px-3 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-300 dark:hover:bg-dark-600"
          :title="t('admin.ops.settings.title')"
          @click="emit('openSettings')"
        >
          <Icon name="cog" size="sm" />
          <span class="hidden sm:inline">{{ t('common.settings') }}</span>
        </button>

        <!-- Enter Fullscreen Button (hidden in fullscreen mode) -->
        <button
          v-if="!props.fullscreen"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-700 transition-colors hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-300 dark:hover:bg-dark-600"
          :title="t('admin.ops.fullscreen.enter')"
          @click="emit('enterFullscreen')"
        >
          <Icon name="expand" size="sm" />
        </button>
      </div>
    </div>

    <div v-if="overview" class="ag-ops-header" :data-fullscreen="props.fullscreen || undefined">
      <!-- Health: the score on one 0–100 bar coloured by its state, and the findings that explain it beside it. -->
      <section class="ag-ops-health" data-testid="ops-health" :data-level="healthLevel">
        <div class="ag-health">
          <div class="ag-health-main">
            <div class="ag-ops-card-head">
              <h3 class="ag-ops-card-title">
                {{ t('admin.ops.healthCondition') }}
                <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.healthHelp')" />
              </h3>
            </div>
            <p class="ag-health-figure">
              <span class="ag-health-score" data-testid="ops-health-score">{{ healthFigure }}</span>
              <span class="ag-health-outof">/ 100</span>
              <span class="ag-ops-state" :data-tone="healthTone" data-testid="ops-health-state">
                <Icon :name="healthIcon" size="sm" />
                {{ healthStateLabel }}
              </span>
            </p>
            <OpsMeter
              size="lg"
              :value="healthMeterValue"
              :tone="healthTone"
              :ticks="healthTicks"
              :scale="healthScale"
              :label="t('admin.ops.healthCondition')"
              :value-text="healthValueText"
              data-testid="ops-health-meter"
            />
            <p class="ag-health-legend" data-testid="ops-health-legend">
              <span v-for="range in healthRanges" :key="range.level" :data-level="range.level" :data-current="range.level === healthLevel ? 'true' : undefined">{{ range.label }} {{ range.span }}</span>
            </p>
            <div v-if="healthParts.length" class="ag-health-parts" data-testid="ops-health-parts">
              <p class="ag-ops-caption">{{ t('admin.ops.healthParts.title') }}</p>
              <ul class="ag-health-part-list">
                <li v-for="part in healthParts" :key="part.key" class="ag-health-part" :data-part="part.key" :data-tone="part.tone">
                  <span class="ag-health-part-name">{{ part.label }}<small>{{ t('admin.ops.healthParts.weight', { weight: part.weight }) }}</small></span>
                  <OpsMeter size="sm" :value="part.score" :tone="part.tone" :label="part.label" :value-text="`${Math.round(part.score)} / 100 · ${part.detail}`" />
                  <strong class="ag-health-part-score">{{ Math.round(part.score) }}</strong>
                  <span class="ag-health-part-detail">{{ part.detail }}</span>
                </li>
              </ul>
              <p class="ag-ops-note">{{ t('admin.ops.healthParts.note') }}</p>
            </div>
            <p v-else class="ag-ops-note" data-testid="ops-health-parts-idle">{{ t('admin.ops.healthParts.idle') }}</p>
          </div>
          <div class="ag-health-findings">
            <p class="ag-ops-caption">
              {{ diagnosisFindingCount ? t('admin.ops.healthMeter.findings', { count: diagnosisFindingCount }) : t('admin.ops.diagnosis.title') }}
            </p>
            <ul class="ag-health-list">
              <li v-for="(item, idx) in diagnosisSummary" :key="idx" class="ag-health-item" :data-type="item.type">
                <Icon :name="DIAGNOSIS_ICONS[item.type]" size="sm" />
                <div class="ag-health-item-copy">
                  <p class="ag-health-item-message">{{ item.message }}</p>
                  <p class="ag-health-item-impact">{{ item.impact }}</p>
                  <p v-if="item.action" class="ag-health-item-action">{{ item.action }}</p>
                </div>
              </li>
            </ul>
            <p v-if="diagnosisMore" class="ag-ops-caption">{{ t('admin.ops.healthMeter.more', { count: diagnosisMore }) }}</p>
            <div v-if="watchShown.length" class="ag-health-watch" data-testid="ops-health-watch">
              <p class="ag-ops-caption">{{ t('admin.ops.healthWatch.title') }}</p>
              <ul class="ag-health-watch-list">
                <li v-for="item in watchShown" :key="item.key" class="ag-health-watch-item" :data-watch="item.key">
                  <span class="ag-health-watch-text">{{ item.text }}</span>
                  <OpsMeter size="sm" :value="Math.min(item.used, 1) * 100" :tone="item.tone" :label="item.label" :value-text="t('admin.ops.healthWatch.used', { share: `${Math.round(item.used * 100)}%` })" />
                  <small class="ag-health-watch-used">{{ t('admin.ops.healthWatch.used', { share: `${Math.round(item.used * 100)}%` }) }}</small>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <details id="ops-diagnosis" class="ag-ops-diagnosis" :open="diagnosisOpen">
          <summary @click.prevent="diagnosisOpen = !diagnosisOpen">{{ t('admin.ops.diagnosis.title') }}</summary>
              <div class="rounded-xl bg-white p-4 shadow-xl ring-1 ring-black/5 dark:bg-dark-800 dark:ring-white/10">
                <h4 class="mb-3 border-b border-gray-100 pb-2 text-sm font-bold text-gray-900 dark:border-dark-700 dark:text-white flex items-center gap-2">
                  {{ t('admin.ops.diagnosis.title') }}
                </h4>

                <div class="space-y-3">
                  <div v-for="(item, idx) in diagnosisReport" :key="idx" class="flex gap-3">
                    <div class="mt-0.5 shrink-0">
                      <Icon name="xCircle" size="sm" v-if="item.type === 'critical'" class="text-red-500" />
                      <Icon name="exclamationTriangle" size="sm" v-else-if="item.type === 'warning'" class="text-yellow-500" />
                      <Icon name="infoCircle" size="sm" v-else class="text-blue-500" />
                    </div>
                    <div class="flex-1">
                      <div class="text-xs font-semibold text-gray-900 dark:text-white">{{ item.message }}</div>
                      <div class="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{{ item.impact }}</div>
                      <div v-if="item.action" class="mt-1 text-[11px] text-blue-600 dark:text-blue-400 flex items-center gap-1">
                        <Icon name="lightbulb" size="xs" />
                        {{ item.action }}
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mt-3 border-t border-gray-100 pt-2 text-[10px] text-gray-400 dark:border-dark-700">
                  {{ t('admin.ops.diagnosis.footer') }}
                </div>
              </div>
        </details>
      </section>

      <!-- Metrics on the golden columns: volume and speed in the wide column (requests, then the duration, TTFT and
           output-speed ladders, whose bars line up down the page); live traffic and reliability in the narrow one. -->
      <div class="ag-ops-metrics" data-testid="ops-metrics">
        <div class="ag-ops-card" data-ops-card="requests">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.requestsTitle') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.totalRequests')" />
            </h3>
            <button
              v-if="!props.fullscreen"
              class="ag-details-action" aria-haspopup="dialog"
              type="button"
              @click="openDetails({ title: t('admin.ops.requestDetails.title') })"
            >
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <dl class="ag-ops-figures" data-count="4">
            <div><dt>{{ t('admin.ops.requests') }}</dt><dd>{{ totalRequestsLabel }}</dd></div>
            <div><dt>{{ bareLabel(t('admin.ops.tokens')) }}</dt><dd>{{ totalTokensLabel }}</dd></div>
            <div><dt>{{ t('admin.ops.avgQps') }}</dt><dd>{{ qpsAvgLabel }}</dd></div>
            <div><dt>{{ t('admin.ops.avgTps') }}</dt><dd>{{ tpsAvgLabel }}</dd></div>
          </dl>
        </div>

        <div class="ag-ops-card" data-ops-card="realtime">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              <span class="ag-live-mark" aria-hidden="true"></span>
              {{ t('admin.ops.realtime.title') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.qps')" />
            </h3>
            <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('admin.ops.realtime.title')">
              <button
                v-for="window in availableRealtimeWindows"
                :key="window"
                type="button"
                :aria-pressed="realtimeWindow === window"
                @click="realtimeWindow = window"
              >
                {{ window }}
              </button>
            </div>
          </div>
          <table class="ag-realtime" data-testid="ops-realtime">
            <thead>
              <tr>
                <td></td>
                <th scope="col">{{ t('admin.ops.current') }}</th>
                <th scope="col">{{ t('admin.ops.peak') }}</th>
                <th scope="col">{{ t('admin.ops.average') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in realtimeRows" :key="row.key">
                <th scope="row">{{ row.label }}</th>
                <td class="ag-realtime-now">{{ row.now }}</td>
                <td>{{ row.peak }}</td>
                <td>{{ row.avg }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="ag-ops-card" data-ops-card="sla">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.sla') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.sla')" />
            </h3>
            <button
              v-if="!props.fullscreen"
              class="ag-details-action" aria-haspopup="dialog"
              type="button"
              @click="openDetails({ title: t('admin.ops.requestDetails.title'), kind: 'error' })"
            >
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <p class="ag-ops-figure">
            <span class="ag-ops-figure-value" data-testid="ops-sla-value"><GlitchValue :value="slaGauge.text" /></span>
            <span v-if="slaGauge.state" class="ag-ops-state" :data-tone="slaGauge.tone">
              <Icon :name="slaGauge.state.icon" size="sm" />
              {{ slaGauge.state.label }}
            </span>
          </p>
          <OpsMeter :value="slaGauge.value" :tone="slaGauge.tone" :ticks="slaGauge.ticks" :scale="slaGauge.scale" :label="t('admin.ops.sla')" :value-text="slaGauge.text" />
          <dl class="ag-ops-figures" data-count="2">
            <div><dt>{{ t('admin.ops.exceptions') }}</dt><dd>{{ formatNumber((overview.request_count_sla ?? 0) - (overview.success_count ?? 0)) }}</dd></div>
            <div><dt>{{ t('admin.ops.successCount') }}</dt><dd>{{ formatNumber(overview.success_count ?? 0) }}</dd></div>
          </dl>
        </div>

        <div class="ag-ops-card" data-ops-card="duration">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.latencyDuration') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.latency')" />
            </h3>
            <button
              v-if="!props.fullscreen"
              class="ag-details-action" aria-haspopup="dialog"
              type="button"
              @click="openDetails({ title: t('admin.ops.latencyDuration'), sort: 'duration_desc' })"
            >
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <p class="ag-ops-figure">
            <span class="ag-ops-figure-value"><GlitchValue :value="formatMs(durationP99Ms)" /></span>
            <span class="ag-ops-figure-unit">ms · P99</span>
          </p>
          <ol class="ag-ladder" :aria-label="t('admin.ops.latencyDuration')">
            <li v-for="row in durationLadder.rows" :key="row.key" class="ag-ladder-row">
              <span class="ag-ladder-label">{{ row.label }}</span>
              <OpsMeter decorative size="sm" :value="row.share" :tone="row.tone" :ticks="durationLadder.ticks" />
              <span class="ag-ladder-value"><GlitchValue :value="row.text" /></span>
            </li>
          </ol>
          <p class="ag-ops-note">
            {{ t('admin.ops.avg') }} <strong>{{ formatMs(durationAvgMs) }}</strong> ms · {{ t('admin.ops.max') }} <strong>{{ formatMs(durationMaxMs) }}</strong> ms
          </p>
        </div>

        <div class="ag-ops-card" data-ops-card="errors">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.requestErrors') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.errors')" />
            </h3>
            <button v-if="!props.fullscreen" class="ag-details-action" aria-haspopup="dialog" type="button" @click="openErrorDetails('request')">
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <p class="ag-ops-figure">
            <span class="ag-ops-figure-value" data-testid="ops-error-rate"><GlitchValue :value="requestErrorGauge.text" /></span>
            <span v-if="requestErrorGauge.state" class="ag-ops-state" :data-tone="requestErrorGauge.tone">
              <Icon :name="requestErrorGauge.state.icon" size="sm" />
              {{ requestErrorGauge.state.label }}
            </span>
          </p>
          <OpsMeter :value="requestErrorGauge.value" :tone="requestErrorGauge.tone" :ticks="requestErrorGauge.ticks" :scale="requestErrorGauge.scale" :label="t('admin.ops.requestErrors')" :value-text="requestErrorGauge.text" />
          <dl class="ag-ops-figures" data-count="2">
            <div><dt>{{ t('admin.ops.errorCount') }}</dt><dd>{{ formatNumber(overview.error_count_sla ?? 0) }}</dd></div>
            <div><dt>{{ bareLabel(t('admin.ops.businessLimited')) }}</dt><dd>{{ formatNumber(overview.business_limited_count ?? 0) }}</dd></div>
          </dl>
        </div>

        <div class="ag-ops-card" data-ops-card="ttft">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              TTFT
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.ttft')" />
            </h3>
            <button
              v-if="!props.fullscreen"
              class="ag-details-action" aria-haspopup="dialog"
              type="button"
              @click="openDetails({ title: t('admin.ops.ttftLabel'), kind: 'success', sort: 'ttft_desc' })"
            >
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <!-- The gateway's own share of TTFT sits beside the figure (below it when the card is narrow), so the card
               keeps the same height as the other ladders in the wide column. -->
          <div class="ag-ops-figure-row">
            <p class="ag-ops-figure">
              <span class="ag-ops-figure-value"><GlitchValue :value="formatMs(ttftP99Ms)" /></span>
              <span class="ag-ops-figure-unit">ms · P99</span>
              <span v-if="ttftHeadlineState" class="ag-ops-state" :data-tone="ttftTone(ttftP99Ms)">
                <Icon :name="ttftHeadlineState.icon" size="sm" />
                {{ ttftHeadlineState.label }}
              </span>
            </p>
            <div
              v-if="gatewayOverhead"
              class="ag-ops-gateway"
              data-testid="gateway-overhead"
            >
              <p class="ag-ops-pair">
                <span>{{ bareLabel(t('admin.ops.gatewayOverheadLabel')) }}</span>
                <strong
                  :class="getThresholdColorClass(gatewayOverheadLevel)"
                  :data-tone="gatewayOverheadLevel === 'warning' ? 'warn' : undefined"
                  data-testid="gateway-overhead-p90"
                >{{ gatewayOverheadP90Ms ?? '—' }}</strong>
                <span>ms</span>
                <span class="ag-ops-pair-scope" data-testid="gateway-overhead-scope">
                  ({{ t('admin.ops.gatewayOverheadScope', { minutes: gatewayOverhead.window_minutes }) }})
                </span>
              </p>
              <p v-if="gatewayUploadP90Ms != null" class="ag-ops-pair" data-testid="gateway-upload">
                <span>{{ bareLabel(t('admin.ops.gatewayUploadLabel')) }}</span>
                <strong data-testid="gateway-upload-p90">{{ gatewayUploadP90Ms }}</strong>
                <span>ms</span>
                <span class="ag-ops-pair-scope">({{ t('admin.ops.gatewayUploadScope') }})</span>
              </p>
            </div>
          </div>
          <ol class="ag-ladder" aria-label="TTFT">
            <li v-for="row in ttftLadder.rows" :key="row.key" class="ag-ladder-row">
              <span class="ag-ladder-label">{{ row.label }}</span>
              <OpsMeter decorative size="sm" :value="row.share" :tone="row.tone" :ticks="ttftLadder.ticks" />
              <span class="ag-ladder-value" :data-tone="row.tone"><GlitchValue :value="row.text" /></span>
            </li>
          </ol>
          <p class="ag-ops-note">
            {{ t('admin.ops.avg') }} <strong>{{ formatMs(ttftAvgMs) }}</strong> ms · {{ t('admin.ops.max') }} <strong>{{ formatMs(ttftMaxMs) }}</strong> ms
            <template v-if="ttftLimitMs != null"> · {{ t('admin.ops.metricGauge.limit', { value: `${formatMs(ttftLimitMs)} ms` }) }}</template>
          </p>
        </div>

        <div class="ag-ops-card" data-ops-card="upstream">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.upstreamErrors') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.upstreamErrors')" />
            </h3>
            <button v-if="!props.fullscreen" class="ag-details-action" aria-haspopup="dialog" type="button" @click="openErrorDetails('upstream')">
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
          <p class="ag-ops-figure">
            <span class="ag-ops-figure-value" data-testid="ops-upstream-rate"><GlitchValue :value="upstreamErrorGauge.text" /></span>
            <span v-if="upstreamErrorGauge.state" class="ag-ops-state" :data-tone="upstreamErrorGauge.tone">
              <Icon :name="upstreamErrorGauge.state.icon" size="sm" />
              {{ upstreamErrorGauge.state.label }}
            </span>
          </p>
          <OpsMeter :value="upstreamErrorGauge.value" :tone="upstreamErrorGauge.tone" :ticks="upstreamErrorGauge.ticks" :scale="upstreamErrorGauge.scale" :label="t('admin.ops.upstreamErrors')" :value-text="upstreamErrorGauge.text" />
          <dl class="ag-ops-figures" data-count="2">
            <div><dt>{{ t('admin.ops.errorCountExcl429529') }}</dt><dd>{{ formatNumber(overview.upstream_error_count_excl_429_529 ?? 0) }}</dd></div>
            <div><dt>429/529</dt><dd>{{ formatNumber((overview.upstream_429_count ?? 0) + (overview.upstream_529_count ?? 0)) }}</dd></div>
          </dl>
        </div>

        <!-- Per-request output speed, separate from system throughput. -->
        <div class="ag-ops-card" data-ops-card="output" data-testid="output-tps-card">
          <div class="ag-ops-card-head">
            <h3 class="ag-ops-card-title">
              {{ t('admin.ops.outputTps') }}
              <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.outputTps')" />
            </h3>
          </div>
          <p class="ag-ops-figure">
            <span class="ag-ops-figure-value" data-testid="output-tps-p50"><GlitchValue :value="overview.output_tps?.p50?.toFixed(1) ?? '—'" /></span>
            <span class="ag-ops-figure-unit">tok/s (P50)</span>
          </p>
          <ol class="ag-ladder" :aria-label="t('admin.ops.outputTps')">
            <li v-for="row in outputTpsLadder.rows" :key="row.key" class="ag-ladder-row">
              <span class="ag-ladder-label">{{ row.label }}</span>
              <OpsMeter decorative size="sm" :value="row.share" :tone="row.tone" />
              <span class="ag-ladder-value" :data-testid="row.key === 'p50' ? undefined : `output-tps-${row.key}`"><GlitchValue :value="row.text" /></span>
            </li>
          </ol>
          <p class="ag-ops-note" data-testid="output-tps-samples">
            {{ t('admin.ops.outputTpsSamples', { count: overview.output_tps == null ? '—' : formatNumber(overview.output_tps.sample_count) }) }}
          </p>
        </div>
      </div>

      <!-- System: the readings behind the infrastructure part of the score, one bar each on one scale. The bars sit in
           the wide column and their detail in the narrow one, on the same column line as the cards above. -->
      <section class="ag-ops-system" data-testid="ops-system">
        <div class="ag-system-head">
          <h3 class="ag-ops-card-title">{{ t('admin.ops.systemHealth') }}</h3>
        </div>
        <div v-for="row in systemRows" :key="row.key" class="ag-system-row" :data-system="row.key">
          <div class="ag-system-main">
            <span class="ag-system-label">
              {{ row.label }}
              <HelpTooltip v-if="!props.fullscreen" :content="row.help" />
            </span>
            <OpsMeter :value="row.share" :tone="row.tone" :ticks="row.ticks" :label="row.label" :value-text="row.value" />
            <span class="ag-system-value" :data-tone="row.tone">
              <Icon v-if="row.icon" :name="row.icon" size="sm" />
              {{ row.value }}
            </span>
          </div>
          <div class="ag-system-note">
            <span>{{ row.note }}</span>
            <button v-if="row.key === 'jobs' && !props.fullscreen" class="ag-details-action" aria-haspopup="dialog" type="button" @click="openJobsDetails">
              {{ t('admin.ops.requestDetails.details') }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <BaseDialog :show="showJobsDetails" :title="t('admin.ops.jobs')" width="wide" @close="showJobsDetails = false">
      <EmptyState v-if="!jobHeartbeats.length" compact :title="t('admin.ops.noData')" />
      <div v-else class="space-y-3">
        <div
          v-for="hb in jobHeartbeats"
          :key="hb.job_name"
          class="rounded-xl border border-gray-100 bg-white p-4 dark:border-dark-700 dark:bg-dark-900"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="truncate text-sm font-semibold text-gray-900 dark:text-white">{{ hb.job_name }}</div>
            <div class="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
              <span v-if="hb.last_duration_ms != null" class="font-mono">{{ hb.last_duration_ms }}ms</span>
              <span>{{ formatTimeShort(hb.updated_at) }}</span>
            </div>
          </div>

          <div class="mt-2 grid grid-cols-1 gap-2 text-xs text-gray-600 dark:text-gray-300 sm:grid-cols-2">
            <div>
              {{ t('admin.ops.lastSuccess') }} <span class="font-mono">{{ formatTimeShort(hb.last_success_at) }}</span>
            </div>
            <div>
              {{ t('admin.ops.lastError') }} <span class="font-mono">{{ formatTimeShort(hb.last_error_at) }}</span>
            </div>
            <div>
              {{ t('admin.ops.result') }} <span class="font-mono">{{ hb.last_result || '-' }}</span>
            </div>
          </div>

          <div
            v-if="hb.last_error"
            class="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-900/20 dark:text-rose-300"
          >
            {{ hb.last_error }}
          </div>
        </div>
      </div>
    </BaseDialog>

    <!-- Custom Time Range Dialog -->
    <BaseDialog :show="showCustomTimeRangeDialog" :title="t('admin.ops.timeRange.custom')" width="narrow" @close="handleCustomTimeRangeCancel">
      <div class="space-y-4">
        <div>
          <label :for="`${fieldId}-custom-start-time-input`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ t('admin.ops.customTimeRange.startTime') }}
          </label>
          <input :id="`${fieldId}-custom-start-time-input`"
            v-model="customStartTimeInput"
            type="datetime-local"
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-dark-600 dark:bg-dark-800 dark:text-white"
          />
        </div>
        <div>
          <label :for="`${fieldId}-custom-end-time-input`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ t('admin.ops.customTimeRange.endTime') }}
          </label>
          <input :id="`${fieldId}-custom-end-time-input`"
            v-model="customEndTimeInput"
            type="datetime-local"
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-dark-600 dark:bg-dark-800 dark:text-white"
          />
        </div>
        <div class="flex justify-end gap-3 pt-2">
          <button
            type="button"
            class="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-300 dark:hover:bg-dark-600"
            @click="handleCustomTimeRangeCancel"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            class="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600"
            @click="handleCustomTimeRangeConfirm"
          >
            {{ t('common.confirm') }}
          </button>
        </div>
      </div>
    </BaseDialog>
  </div>
</template>
