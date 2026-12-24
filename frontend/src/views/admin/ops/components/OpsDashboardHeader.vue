<script setup lang="ts">
import GlitchValue from '@/components/common/GlitchValue.vue'
import { useId, computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import Icon from '@/components/icons/Icon.vue'
import RefreshStamp from '@/components/admin/dashboard/RefreshStamp.vue'
import OpsBars, { type OpsBar } from './OpsBars.vue'
import OpsMeter, { type MeterTone } from './OpsMeter.vue'
import OpsReading from './OpsReading.vue'
import { adminAPI } from '@/api'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'
import type { OpsRequestDetailsPreset } from './OpsRequestDetailsModal.vue'
import { formatDateTimeLocalInput } from '@/utils/format'
import { dayOf, formatTimeSpan, minuteOf } from '../utils/opsFormatters'
import {
  clampPercent, formatWhole, GATEWAY_OVERHEAD_P90_WARN_MS, isFiniteNumber, jobFailing, limitGauge, slaGauge, trimNumber, TTFT_P90_WARN_MS, type Gauge
} from '../utils/opsReadings'

const fieldId = useId()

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
  /** The automatic interval, so the refresh button can say when the next one comes. */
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

const overview = computed(() => props.overview ?? null)

// --- Range and scope ---

const showCustomTimeRangeDialog = ref(false)
const customStartTimeInput = ref('')
const customEndTimeInput = ref('')

/** Both ends in the browser's own form (YYYY-MM-DDTHH:mm), which sorts as text. */
const customRangeReady = computed(() => Boolean(customStartTimeInput.value && customEndTimeInput.value && customStartTimeInput.value < customEndTimeInput.value))

const groups = ref<Array<{ id: number; name: string; platform: string }>>([])

const platformOptions = computed(() => [
  { value: '', label: t('admin.accounts.allPlatforms') },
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
      ? formatTimeSpan(props.customStartTime, props.customEndTime)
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
  return [{ value: null, label: t('admin.accounts.allGroups') }, ...filtered.map((g) => ({ value: g.id, label: g.name }))]
})

/** On a wall there are no controls: the range and the scope are words. */
const scopeText = computed(() => [
  timeRangeOptions.value.find((option) => option.value === props.timeRange)?.label,
  props.platform && platformOptions.value.find((option) => option.value === props.platform)?.label,
  props.groupId && groupOptions.value.find((option) => option.value === props.groupId)?.label
].filter(Boolean).join(' · '))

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
  if (!customRangeReady.value) return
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

/** When the figures on screen were read: the time, and the day too once it is another one. */
const updatedText = computed(() => {
  const d = props.lastUpdated
  if (!d) return '—'
  const time = `${minuteOf(d)}:${String(d.getSeconds()).padStart(2, '0')}`
  return d.toDateString() === new Date().toDateString() ? time : `${dayOf(d)} ${time}`
})

// --- The four configured limits ---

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

const ttftP99Ms = computed(() => overview.value?.ttft?.p99_ms ?? null)

const asPercent = (value: number) => `${value.toFixed(2)}%`
const asLimit = (value: number) => `${trimNumber(value)}%`
const asMs = (value: number) => `${formatWhole(value)} ms`

interface LimitRoom {
  key: 'sla' | 'errors' | 'upstream' | 'ttft'
  label: string
  hint: string
  gauge: Gauge
  testid?: string
  /** The words for near the line and past it. */
  near: string
  past: string
  limitLabel: string
  open: () => void
}

const limitRooms = computed<LimitRoom[]>(() => {
  const limits = props.thresholds
  const over = { near: 'admin.ops.metricGauge.nearLimit', past: 'admin.ops.metricGauge.overLimit', limitLabel: 'admin.ops.metricGauge.limit' }
  return [
    {
      key: 'sla',
      label: t('admin.ops.sla'),
      hint: t('admin.ops.tooltips.sla'),
      gauge: slaGauge(slaPercent.value, limits?.sla_percent_min),
      testid: 'ops-sla-value',
      near: 'admin.ops.metricGauge.nearTarget',
      past: 'admin.ops.metricGauge.belowTarget',
      limitLabel: 'admin.ops.metricGauge.target',
      open: () => emit('openRequestDetails', { title: t('admin.ops.requestDetails.title'), kind: 'error' })
    },
    {
      key: 'errors',
      label: t('admin.ops.requestErrors'),
      hint: t('admin.ops.tooltips.errors'),
      gauge: limitGauge(errorRatePercent.value, limits?.request_error_rate_percent_max, asPercent, asLimit),
      testid: 'ops-error-rate',
      ...over,
      open: () => emit('openErrorDetails', 'request')
    },
    {
      key: 'upstream',
      label: t('admin.ops.upstreamErrors'),
      hint: t('admin.ops.tooltips.upstreamErrors'),
      gauge: limitGauge(upstreamErrorRatePercent.value, limits?.upstream_error_rate_percent_max, asPercent, asLimit),
      testid: 'ops-upstream-rate',
      ...over,
      open: () => emit('openErrorDetails', 'upstream')
    },
    {
      key: 'ttft',
      label: 'TTFT P99',
      hint: t('admin.ops.tooltips.ttft'),
      gauge: limitGauge(ttftP99Ms.value, limits?.ttft_p99_ms_max, asMs),
      ...over,
      open: () => emit('openRequestDetails', { title: t('admin.ops.ttftLabel'), kind: 'success', sort: 'ttft_desc' })
    }
  ]
})
/** Near the line or past it, the note is that state and the line's own number; within it, the line alone. */
const stateOf = (room: LimitRoom) => (room.gauge.tone === 'crit' ? t(room.past) : room.gauge.tone === 'warn' ? t(room.near) : undefined)
const noteOf = (room: LimitRoom) => (room.gauge.limit === '—' || stateOf(room) ? room.gauge.limit : t(room.limitLabel, { value: room.gauge.limit }))

// --- Health score ---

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

// The bands match the backend's reading of the score and the diagnosis below: under 60 is critical, under 90 needs
// attention.
type HealthLevel = 'idle' | 'unknown' | 'good' | 'warn' | 'crit'
const HEALTH_CRIT_BELOW = 60
const HEALTH_WARN_BELOW = 90
const healthTicks = [HEALTH_CRIT_BELOW, HEALTH_WARN_BELOW]
const healthScale = healthTicks.map((at) => ({ at, label: String(at) }))
const healthRanges = computed(() => [
  { level: 'crit' as const, label: t('admin.ops.healthMeter.critical'), span: `0–${HEALTH_CRIT_BELOW - 1}` },
  { level: 'warn' as const, label: t('admin.ops.riskyStatus'), span: `${HEALTH_CRIT_BELOW}–${HEALTH_WARN_BELOW - 1}` },
  { level: 'good' as const, label: t('admin.ops.healthyStatus'), span: `${HEALTH_WARN_BELOW}–100` }
])

const healthLevel = computed<HealthLevel>(() => {
  if (!overview.value) return 'unknown'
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
const healthTone = computed<MeterTone>(() => (healthLevel.value === 'idle' || healthLevel.value === 'unknown' ? 'unknown' : healthLevel.value))
const HEALTH_BADGES = { idle: 'badge-gray', unknown: 'badge-gray', good: 'badge-success', warn: 'badge-warning', crit: 'badge-danger' } as const
const HEALTH_LABELS = {
  idle: 'admin.ops.idleStatus',
  unknown: 'admin.ops.healthMeter.unknown',
  good: 'admin.ops.healthyStatus',
  warn: 'admin.ops.riskyStatus',
  crit: 'admin.ops.healthMeter.critical'
} as const
const healthStateLabel = computed(() => t(HEALTH_LABELS[healthLevel.value]))
const healthValueText = computed(() => `${healthFigure.value} / 100 · ${healthStateLabel.value}`)

// What the score is made of. The backend's own formula (backend/internal/service/ops_health_score.go), recomputed from
// the readings on this page: business 70% (client-visible error rate, TTFT P90) and infrastructure 30% (storage 40%,
// CPU and memory 30%, background jobs 30% of it). Each part is its own 0–100 score; the weight says how much it carries.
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
/** Before the first answer every row stands where it will, with a dash, so nothing below moves when the answer comes. */
const waiting = computed(() => !overview.value && props.loading)
const healthParts = computed<HealthPart[]>(() => {
  const ov = overview.value
  if (waiting.value) return partsOf(null).map((part) => ({ ...part, score: 0, detail: '', tone: 'unknown' as const }))
  if (!ov || !healthHasScore.value) return []
  return partsOf(ov).map((part) => ({ ...part, score: clampPercent(part.score), tone: partTone(part.score) }))
})
function partsOf(ov: OpsDashboardOverview | null): Array<Omit<HealthPart, 'tone'>> {
  const errorPct = clampPercent((ov?.error_rate ?? 0) * 100)
  const p90 = ov?.ttft?.p90_ms
  const sm = ov?.system_metrics
  const cpu = sm?.cpu_usage_percent
  const mem = sm?.memory_usage_percent
  const cpuScore = isFiniteNumber(cpu) ? partScore(cpu, 80, 100) : 100
  const memScore = isFiniteNumber(mem) ? partScore(mem, 85, 100) : 100
  const jobs = ov?.job_heartbeats ?? []
  const failing = jobs.filter(jobFailing).length
  const storage = sm?.db_ok === false ? 0 : sm?.redis_ok === false ? 50 : 100
  return [
    { key: 'errors', label: t('admin.ops.healthParts.errors'), weight: 35, score: partScore(errorPct, 1, 10), detail: t('admin.ops.healthParts.errorRate', { value: `${trimNumber(errorPct)}%` }) },
    {
      key: 'ttft',
      label: t('admin.ops.healthParts.ttft'),
      weight: 35,
      score: isFiniteNumber(p90) ? partScore(p90, 5000, 20000) : 100,
      detail: isFiniteNumber(p90) ? t('admin.ops.healthParts.ttftP90', { value: `${formatWhole(p90)} ms` }) : '—'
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
      score: jobs.length && failing ? (1 - failing / jobs.length) * 100 : 100,
      detail: jobs.length ? t('admin.ops.healthParts.jobsDetail', { failed: failing, total: jobs.length }) : '—'
    }
  ]
}

// --- Findings: what is wrong, in priority order, with what to do about it ---

interface DiagnosisItem {
  type: 'critical' | 'warning'
  message: string
  impact: string
  action: string
}

/** A finding's three sentences share one name: message, …Impact and …Action. */
const finding = (type: DiagnosisItem['type'], name: string, params: Record<string, unknown> = {}, action: Record<string, unknown> = {}): DiagnosisItem => ({
  type,
  message: t(`admin.ops.diagnosis.${name}`, params),
  impact: t(`admin.ops.diagnosis.${name}Impact`),
  action: t(`admin.ops.diagnosis.${name}Action`, action)
})

const findings = computed<DiagnosisItem[]>(() => {
  const ov = overview.value
  if (!ov || isSystemIdle.value) return []

  const report: DiagnosisItem[] = []

  // Resource diagnostics (highest priority)
  const sm = ov.system_metrics
  if (sm) {
    if (sm.db_ok === false) report.push(finding('critical', 'dbDown'))
    if (sm.redis_ok === false) report.push(finding('warning', 'redisDown'))

    const cpuPct = sm.cpu_usage_percent ?? 0
    if (cpuPct > 90) report.push(finding('critical', 'cpuCritical', { usage: cpuPct.toFixed(1) }))
    else if (cpuPct > 80) report.push(finding('warning', 'cpuHigh', { usage: cpuPct.toFixed(1) }))

    const memPct = sm.memory_usage_percent ?? 0
    if (memPct > 90) report.push(finding('critical', 'memoryCritical', { usage: memPct.toFixed(1) }))
    else if (memPct > 85) report.push(finding('warning', 'memoryHigh', { usage: memPct.toFixed(1) }))
  }

  const ttftP90 = ov.ttft?.p90_ms ?? 0
  if (ttftP90 > TTFT_P90_WARN_MS) report.push(finding('warning', 'ttftHigh', { ttft: formatWhole(ttftP90) }))

  const overhead = ov.gateway_overhead
  if (overhead?.p90_ms != null && overhead.p90_ms > GATEWAY_OVERHEAD_P90_WARN_MS) {
    report.push(finding('warning', 'gatewayOverheadHigh', { ms: formatWhole(overhead.p90_ms) }, {
      processing: formatWhole(overhead.processing_p90_ms),
      routing: formatWhole(overhead.routing_p90_ms)
    }))
  }

  // Error rate diagnostics (adjusted thresholds)
  const upstreamRatePct = (ov.upstream_error_rate ?? 0) * 100
  if (upstreamRatePct > 5) report.push(finding('critical', 'upstreamCritical', { rate: upstreamRatePct.toFixed(2) }))
  else if (upstreamRatePct > 2) report.push(finding('warning', 'upstreamHigh', { rate: upstreamRatePct.toFixed(2) }))

  const errorPct = (ov.error_rate ?? 0) * 100
  if (errorPct > 3) report.push(finding('critical', 'errorHigh', { rate: errorPct.toFixed(2) }))
  else if (errorPct > 0.5) report.push(finding('warning', 'errorElevated', { rate: errorPct.toFixed(2) }))

  // SLA diagnostics
  const slaPct = (ov.sla ?? 0) * 100
  if (slaPct < 90) report.push(finding('critical', 'slaCritical', { sla: slaPct.toFixed(2) }))
  else if (slaPct < 98) report.push(finding('warning', 'slaLow', { sla: slaPct.toFixed(2) }))

  // The score itself is the star above. It is a finding only when nothing else explains it.
  const score = healthScoreValue.value
  if (!report.length && score != null) {
    if (score < 60) report.push(finding('critical', 'healthCritical', { score }))
    else if (score < 90) report.push(finding('warning', 'healthLow', { score }))
  }
  return report
})
// Four rows at first; the rest wait behind their count.
const FINDINGS_SHOWN = 4
const allFindings = ref(false)
const findingsShown = computed(() => (allFindings.value ? findings.value : findings.value.slice(0, FINDINGS_SHOWN)))
const findingsMore = computed(() => Math.max(0, findings.value.length - FINDINGS_SHOWN))

// What to watch next: the readings closest to their configured limits, as the share of the way there (SLA: the share of
// its error budget used). Only readings with a limit are ranked.
interface WatchItem { key: string; label: string; text: string; used: number; tone: MeterTone }
const watchNext = computed<WatchItem[]>(() => {
  if (waiting.value) return [t('admin.ops.sla'), t('admin.ops.requestErrors'), t('admin.ops.upstreamErrors'), 'TTFT P99', 'CPU'].map((label) => ({ key: label, label, text: '', used: 0, tone: 'unknown' }))
  const thresholds = props.thresholds
  const items: WatchItem[] = []
  const add = (key: string, label: string, text: string, used: number) => {
    if (!Number.isFinite(used)) return
    items.push({ key, label, text, used: Math.max(0, used), tone: used >= 1 ? 'crit' : used >= 0.8 ? 'warn' : 'good' })
  }
  const sla = slaPercent.value
  const target = thresholds?.sla_percent_min
  if (sla != null && target != null && target < 100) add('sla', t('admin.ops.sla'), `${trimNumber(sla)}% / ${trimNumber(target)}%`, (100 - sla) / (100 - target))
  const errors = errorRatePercent.value
  const errorLimit = thresholds?.request_error_rate_percent_max
  if (errors != null && errorLimit) add('errors', t('admin.ops.requestErrors'), `${trimNumber(errors)}% / ${trimNumber(errorLimit)}%`, errors / errorLimit)
  const upstream = upstreamErrorRatePercent.value
  const upstreamLimit = thresholds?.upstream_error_rate_percent_max
  if (upstream != null && upstreamLimit) add('upstream', t('admin.ops.upstreamErrors'), `${trimNumber(upstream)}% / ${trimNumber(upstreamLimit)}%`, upstream / upstreamLimit)
  const p99 = ttftP99Ms.value
  const ttftLimit = thresholds?.ttft_p99_ms_max
  if (isFiniteNumber(p99) && ttftLimit) add('ttft', 'TTFT P99', `${formatWhole(p99)} / ${formatWhole(ttftLimit)} ms`, p99 / ttftLimit)
  const cpu = overview.value?.system_metrics?.cpu_usage_percent
  if (isFiniteNumber(cpu)) add('cpu', 'CPU', `${cpu.toFixed(1)}% / 80%`, cpu / 80)
  const mem = overview.value?.system_metrics?.memory_usage_percent
  if (isFiniteNumber(mem)) add('memory', t('admin.ops.memory'), `${mem.toFixed(1)}% / 85%`, mem / 85)
  return items.sort((a, b) => b.used - a.used)
})
const usedText = (item: WatchItem) => (item.tone === 'unknown' ? '—' : `${Math.round(item.used * 100)}%`)

/** Beside the state, one thing: how many problems there are, or why nothing is scored. */
const healthReason = computed(() => {
  if (healthLevel.value === 'idle') return t('admin.ops.diagnosis.idleImpact')
  return findings.value.length ? t('admin.ops.healthMeter.findings', { count: findings.value.length }) : ''
})

// Open at rest (owner, 5 December: "we should not just have the blank space underneath the health bar"); folded, its name
// stays.
const breakdownOpen = ref(true)
const WATCH_SHOWN = 5
/** With three things wrong already, what may go wrong next is noise. */
const watchShown = computed(() => (findings.value.length >= 3 ? [] : watchNext.value.slice(0, WATCH_SHOWN)))
const breakdown = computed<Array<{ key: string; title: string; rows: OpsBar[] }>>(() => [
  {
    key: 'parts',
    title: t('admin.ops.healthParts.title'),
    rows: healthParts.value.map((part) => ({
      key: part.key, label: part.label, side: t('admin.ops.healthParts.weight', { weight: part.weight }), text: part.detail, share: part.score, tone: part.tone,
      ...(waiting.value ? { value: '—' } : { value: String(Math.round(part.score)), valueText: `${Math.round(part.score)} / 100 · ${part.detail}` })
    }))
  },
  {
    key: 'watch',
    title: t('admin.ops.healthWatch.title'),
    rows: watchShown.value.map((item) => ({
      key: item.key, label: item.label, text: item.text, value: usedText(item), share: Math.min(item.used, 1) * 100, tone: item.tone,
      valueText: t('admin.ops.healthWatch.used', { share: usedText(item) })
    }))
  }
].filter((list, index) => list.rows.length && healthParts.value.length && (breakdownOpen.value || index === 0)))
</script>

<template>
  <!-- What the page answers before anything is opened: is it well (the star), what is wrong and what to do (the findings,
       only when there are any), and how far each configured limit is. Everything else waits behind the tabs below. One
       part: the title, the scope it is read over, and all it names. -->
  <div class="ag-part" data-testid="ops-head">
    <header class="ag-title-card" data-testid="ops-controls">
      <div class="ag-title-side">
        <template v-if="!props.fullscreen">
          <Icon name="calendar" size="sm" class="ag-fill-mark" aria-hidden="true" />
          <Select
            class="ag-fill"
            :aria-label="t('admin.ops.systemLogs.timeRange')"
            :model-value="timeRange"
            :options="timeRangeOptions"
            :searchable="false"
            @update:model-value="handleTimeRangeChange"
          />
        </template>
        <span v-else class="ag-title-word">{{ scopeText }}</span>
      </div>
      <h2 :id="`${fieldId}-health`">{{ props.fullscreen ? t('admin.ops.title') : t('admin.ops.healthCondition') }}</h2>
      <!-- Refresh with its time is one control, full screen its neighbour. -->
      <div class="ag-title-side">
        <div class="ops-tools">
          <RefreshStamp
            :loading="loading"
            :disabled="loading"
            :countdown="props.autoRefreshEnabled ? (props.autoRefreshCountdown ?? null) : null"
            :interval="props.autoRefreshIntervalSeconds ?? null"
            @refresh="emit('refresh')"
          >
            <time data-testid="ops-updated" :datetime="props.lastUpdated?.toISOString()" :title="props.lastUpdated?.toLocaleString()">{{ updatedText }}</time>
          </RefreshStamp>
          <button
            type="button"
            class="btn btn-secondary"
            data-ag-icon-only
            :title="t(props.fullscreen ? 'admin.ops.fullscreen.exit' : 'admin.ops.fullscreen.enter')"
            :aria-label="t(props.fullscreen ? 'admin.ops.fullscreen.exit' : 'admin.ops.fullscreen.enter')"
            @click="props.fullscreen ? emit('exitFullscreen') : emit('enterFullscreen')"
          >
            <Icon :name="props.fullscreen ? 'x' : 'expand'" size="sm" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>

    <div v-if="!props.fullscreen" class="ag-controls">
      <div class="ag-tool-room ops-scope" data-testid="ops-scope">
        <Select :aria-label="t('admin.ops.errorLog.platform')" :model-value="platform" :options="platformOptions" @update:model-value="handlePlatformChange" />
        <Select :aria-label="t('admin.ops.errorLog.group')" :model-value="groupId" :options="groupOptions" @update:model-value="handleGroupChange" />
        <button type="button" class="btn btn-secondary" aria-haspopup="dialog" @click="emit('openAlertRules')">{{ t('admin.ops.alertRules.manage') }}</button>
        <button type="button" class="btn btn-secondary" aria-haspopup="dialog" @click="emit('openSettings')">{{ t('common.settings') }}</button>
      </div>
    </div>
    <Select
      v-if="false"
      :aria-label="t('admin.settings.opsMonitoring.queryMode')"
      :model-value="queryMode"
      :options="queryModeOptions"
      @update:model-value="handleQueryModeChange"
    />

    <!-- Two sections: the score, what is wrong and what the score is made of, in one frame that explains itself; then how far
         each configured limit is. -->
    <div class="ag-sections">
      <div class="ag-rooms" style="--ag-rooms: 1">
        <section class="ag-star ops-star" data-testid="ops-health" :data-level="healthLevel" :aria-labelledby="`${fieldId}-health`">
          <div class="account-hero-amount"><p class="account-hero-figure" style="--ag-digits: 3" data-testid="ops-health-score"><GlitchValue :value="healthFigure" /></p></div>
          <div data-span="half">
            <OpsMeter
              :value="healthMeterValue"
              :tone="healthTone"
              :ticks="healthTicks"
              :scale="breakdownOpen ? healthScale : []"
              :label="t('admin.ops.healthCondition')"
              :value-text="healthValueText"
              data-testid="ops-health-meter"
            />
          </div>
          <LoadingSpinner v-if="!overview && props.loading" size="sm" class="ops-state-waiting" />
          <p v-else class="account-runway-figure ops-state">
            <strong class="badge" :class="HEALTH_BADGES[healthLevel]" data-testid="ops-health-state" :data-tone="healthTone">{{ healthStateLabel }}</strong>
            <span v-if="healthReason" data-testid="ops-health-reason">{{ healthReason }}</span>
          </p>
        </section>

        <section v-if="findings.length" class="ag-section" :aria-label="t('admin.ops.diagnosis.title')" data-testid="ops-diagnosis">
          <ul class="ops-findings" data-testid="ops-findings">
            <li v-for="item in findingsShown" :key="item.message" :data-type="item.type">
              <div>
                <p class="ops-finding-message"><span class="badge" :class="item.type === 'critical' ? 'badge-danger' : 'badge-warning'">{{ item.message }}</span></p>
                <p>{{ item.impact }}</p>
              </div>
              <p>{{ item.action }}</p>
            </li>
          </ul>
          <div v-if="findingsMore" class="ag-floor">
            <button type="button" class="btn btn-secondary" :aria-expanded="allFindings" data-testid="ops-findings-more" @click="allFindings = !allFindings">
              {{ allFindings ? t('common.collapse') : t('admin.ops.healthMeter.more', { count: findingsMore }) }}
            </button>
          </div>
        </section>

        <!-- What the score is made of and what stands nearest to its limit. Under the bar it stands first, unless something is
             wrong: then that does. Its name's own quarter folds it. -->
        <div v-if="breakdown.length" class="ag-rooms" style="--ag-rooms: 1" data-testid="ops-health-breakdown">
          <div class="ag-rooms" data-stack :style="{ '--ag-rooms': breakdown.length }">
            <section v-for="(list, index) in breakdown" :key="list.key" class="ag-section" :data-testid="`ops-health-${list.key}`">
              <TitleCard :title="list.title">
                <template #right>
                  <button v-if="index === 0 && !props.fullscreen" type="button" class="btn" data-fold :aria-expanded="breakdownOpen" :aria-label="t('admin.ops.healthParts.title')" data-testid="ops-health-how" @click="breakdownOpen = !breakdownOpen">
                    <Icon name="chevronDown" size="md" :class="breakdownOpen && 'rotate-180'" aria-hidden="true" />
                  </button>
                </template>
              </TitleCard>
              <OpsBars v-if="breakdownOpen" fill :rows="list.rows" />
            </section>
          </div>
          <div v-if="breakdownOpen" class="ag-rooms ops-ranges" style="--ag-rooms: 3" data-testid="ops-health-legend">
            <span v-for="range in healthRanges" :key="range.level" :data-level="range.level" :data-current="range.level === healthLevel ? 'true' : undefined">{{ range.label }} {{ range.span }}</span>
          </div>
        </div>
      </div>

      <dl class="ag-rooms ops-limits" data-testid="ops-metrics">
        <OpsReading
          v-for="room in limitRooms"
          :key="room.key"
          :data-limit="room.key"
          :label="room.label"
          :hint="room.hint"
          :value="room.gauge.text"
          :value-testid="room.testid"
          :share="room.gauge.value"
          :tone="room.gauge.tone"
          :ticks="room.gauge.ticks"
          :span="room.gauge.span"
          :state="stateOf(room)"
          :note="noteOf(room)"
          :door="!props.fullscreen"
          @open="room.open"
        />
      </dl>
    </div>

    <!-- Custom Time Range Dialog -->
    <BaseDialog :show="showCustomTimeRangeDialog" :title="t('admin.ops.customTimeRange.title')" @close="handleCustomTimeRangeCancel">
      <div class="ag-sections">
        <div class="ag-form">
          <div>
            <label :for="`${fieldId}-custom-start-time-input`" class="input-label">{{ t('admin.ops.customTimeRange.startTime') }}</label>
            <input :id="`${fieldId}-custom-start-time-input`" v-model="customStartTimeInput" type="datetime-local" class="input" :max="customEndTimeInput || undefined" />
          </div>
          <div>
            <label :for="`${fieldId}-custom-end-time-input`" class="input-label">{{ t('admin.ops.customTimeRange.endTime') }}</label>
            <input :id="`${fieldId}-custom-end-time-input`" v-model="customEndTimeInput" type="datetime-local" class="input" :min="customStartTimeInput || undefined" />
          </div>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="handleCustomTimeRangeCancel">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="!customRangeReady" @click="handleCustomTimeRangeConfirm">{{ t('common.confirm') }}</button>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
/* Quarters where a word, a figure and a line fit on one line each; pairs below that. */
.ops-limits { --ag-rooms: 4; margin: 0; }
@media (max-width: 1151px) { .ops-limits { --ag-rooms: 2; } }
/* The right side is the left field's twin: the time beside the refresh, full screen at the wall. */
.ops-tools { display: grid; grid-template-columns: minmax(0, 1fr) var(--ag-control); gap: var(--ag-gap-set); width: 100%; }
/* The outer two of the four stand on the edges of the title card's fields; a phone takes them in pairs. */
:root body .ops-scope:not(#ag) { grid-auto-flow: row; grid-template-columns: 25% minmax(0, 1fr) minmax(0, 1fr) 25%; }
@media (max-width: 767px) { :root body .ops-scope:not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
:root body .ops-state > .badge:not(#ag):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* The mark at the word's left is answered at its right, so a state that stands alone keeps to the axis. */
.ops-state:not(:has(> span))::after { content: ''; width: var(--ag-space-02); }
/* While the first answer is on its way the mark stands on the state's own line, so the star keeps its height. */
.ops-state-waiting { margin-block: var(--ag-space-01); }
:root body .ops-ranges > span:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); padding: 0 var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-ranges > span[data-current]:not(#ag) { font-weight: 600; color: var(--ag-ink) !important; }
/* What is wrong at the left wall, what to do at the right, one height for every row. */
.ops-findings { display: grid; grid-auto-rows: 1fr; margin: 0; padding: 0; list-style: none; }
.ops-findings > li { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: var(--ag-space-06); min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-space-06); }
:root body .ops-findings > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ops-findings p:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .ops-findings > li > p:not(#ag) { text-align: right; text-wrap: balance; }
:root body .ops-findings .badge:not(#ag):not(#ag) { align-items: baseline; justify-content: flex-start; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: left; }
@media (max-width: 767px) {
  .ops-findings { grid-auto-rows: auto; }
  .ops-findings > li { grid-template-columns: minmax(0, 1fr); gap: var(--ag-space-02); padding: var(--ag-space-04) var(--ag-space-05); }
  :root body .ops-findings > li > p:not(#ag) { text-align: left; text-wrap: pretty; }
}
</style>
