/**
 * Ops readings: the numbers of the monitoring page and how each is judged. Pure functions, shared by the header (the
 * four configured limits), the speed ladders, the system rooms and the marks on the page's tabs.
 */
import type { OpsDashboardOverview, OpsJobHeartbeat, OpsMetricThresholds } from '@/api/admin/ops'
import type { MeterTone } from '../components/OpsMeter.vue'
import { formatMemorySizeMB } from './opsFormatters'

export type Translate = (key: string, params?: Record<string, unknown>) => string
export type ThresholdLevel = 'normal' | 'warning' | 'critical'

export const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

/** A scale end rounded up to 1, 2, 2.5 or 5 times a power of ten, so its label reads as a plain number. */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value - 1e-9) ?? 10
  return step * power
}

const wholeNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const trimNumber = (value: number) => String(Number(value.toFixed(3)))
export const formatWhole = (value: number | null | undefined) => (isFiniteNumber(value) ? wholeNumber.format(Math.round(value)) : '—')
/** Rates keep one decimal below 100 (0.1 QPS matters); above it the decimal is noise and only widens the column. */
export const formatRate = (value: number | null | undefined) => {
  if (!isFiniteNumber(value)) return '—'
  return Math.abs(value) >= 100 ? wholeNumber.format(Math.round(value)) : oneDecimal.format(value)
}

/** SLA is "higher is better": below the target is critical, within 0.1 point above it a warning. */
export function slaLevel(percent: number | null, target: number | null | undefined): ThresholdLevel {
  if (percent == null || target == null) return 'normal'
  if (percent < target) return 'critical'
  return percent < target + 0.1 ? 'warning' : 'normal'
}

/** TTFT and the error rates are "lower is better": at the limit is critical, from 80% of the way a warning. */
export function limitLevel(value: number | null | undefined, limit: number | null | undefined): ThresholdLevel {
  if (!isFiniteNumber(value) || limit == null) return 'normal'
  if (value >= limit) return 'critical'
  return value >= limit * 0.8 ? 'warning' : 'normal'
}

/** A threshold that is not configured leaves the bar in the neutral ink, never in the "good" colour. */
export function toneOf(level: ThresholdLevel, configured: boolean): MeterTone {
  if (!configured) return 'neutral'
  if (level === 'critical') return 'crit'
  return level === 'warning' ? 'warn' : 'good'
}

/** A gauge: the reading on its own scale, the configured limit as a tick, and the two ends of the scale. */
export interface Gauge {
  text: string
  value: number
  tone: MeterTone
  ticks: number[]
  /** The limit as printed ("99.5%"), or an em dash when none is configured. */
  limit: string
  /** The two ends of the bar, for its tooltip. */
  span: string
}

/** SLA: the scale starts at the highest of 99.9, 99, 95 and 90 that leaves both the reading and the target on it. */
export function slaGauge(sla: number | null, target: number | null | undefined): Gauge {
  const low = Math.min(sla ?? 100, target ?? 100)
  const floor = [99.9, 99, 95, 90].find((candidate) => candidate < low) ?? 0
  const at = (value: number) => clampPercent(((value - floor) / (100 - floor)) * 100)
  return {
    text: sla == null ? '—' : `${sla.toFixed(3)}%`,
    value: sla == null ? 0 : at(sla),
    tone: sla == null ? 'unknown' : toneOf(slaLevel(sla, target), target != null),
    ticks: target == null ? [] : [at(target)],
    limit: target == null ? '—' : `${trimNumber(target)}%`,
    span: `${trimNumber(floor)}% – 100%`,
  }
}

/** The scale runs to twice the limit, so the limit's tick stands in the middle, or past the reading. */
export function limitGauge(value: number | null, limit: number | null | undefined, format: (value: number) => string, formatLimit = format): Gauge {
  const configured = limit != null && limit > 0
  const reach = (value ?? 0) * 1.25
  const top = configured && reach <= limit * 2 ? limit * 2 : niceCeil(Math.max(configured ? limit * 2 : 1, reach))
  const at = (reading: number) => clampPercent((reading / top) * 100)
  return {
    text: value == null ? '—' : format(value),
    value: value == null ? 0 : at(value),
    tone: value == null ? 'unknown' : toneOf(limitLevel(value, limit), configured),
    ticks: configured ? [at(limit)] : [],
    limit: configured ? formatLimit(limit) : '—',
    span: `${formatLimit(0)} – ${formatLimit(top)}`,
  }
}

export interface LadderRow {
  key: string
  label: string
  text: string
  share: number
  tone: MeterTone
}

export interface Ladder {
  rows: LadderRow[]
  ticks: number[]
}

/**
 * Percentile ladders: one bar per percentile on one scale, so the tail reads as the bars grow. A limit within reach
 * (up to φ times the longest bar) shows as a tick; the scale runs a tenth past it, so the tick never sits on the frame.
 */
export function buildLadder(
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

/** A TTFT row takes the warning or alert colour only when it passes the configured limit; others stay neutral. */
export function ttftTone(value: number | null | undefined, thresholds: OpsMetricThresholds | null | undefined): MeterTone {
  const level = limitLevel(value, thresholds?.ttft_p99_ms_max)
  return level === 'critical' ? 'crit' : level === 'warning' ? 'warn' : 'neutral'
}

// The same TTFT P90 band as the backend health score (full marks up to 5s, zero at 20s).
export const TTFT_P90_WARN_MS = 5000
// The gateway's own pre-upstream time is normally tens of milliseconds.
export const GATEWAY_OVERHEAD_P90_WARN_MS = 300
/** Speed problems that the speed view holds: the usual wait for a first token, and the gateway's own share of it. */
export function speedProblems(overview: OpsDashboardOverview | null | undefined): number {
  return [
    (overview?.ttft?.p90_ms ?? 0) > TTFT_P90_WARN_MS,
    (overview?.gateway_overhead?.p90_ms ?? 0) > GATEWAY_OVERHEAD_P90_WARN_MS
  ].filter(Boolean).length
}

/** A job fails while its last error is newer than its last success. */
export const jobFailing = (job: OpsJobHeartbeat | null | undefined) =>
  Boolean(job?.last_error_at && (!job.last_success_at || job.last_error_at > job.last_success_at))

export interface SystemReading {
  key: 'cpu' | 'memory' | 'db' | 'redis' | 'goroutines' | 'jobs'
  label: string
  value: string
  share: number
  tone: MeterTone
  ticks: number[]
  /** Past a line: its word. The note then says which line, or what stands behind the reading. */
  state?: string
  note: string
  /** The bar's two ends, on hover. */
  span?: string
  /** What the name does not say, on hover. */
  hint?: string
}

const GOROUTINES_WARN = 8_000
const GOROUTINES_CRIT = 15_000
const GOROUTINE_SCALE = niceCeil(GOROUTINES_CRIT * 1.25)
const usageTone = (value: number | null, warnAt: number, critAt: number): MeterTone =>
  value == null ? 'unknown' : value >= critAt ? 'crit' : value >= warnAt ? 'warn' : 'good'
const finite = (value: number | null | undefined) => (isFiniteNumber(value) ? value : null)
const joined = (parts: Array<string | false>) => parts.filter(Boolean).join(' · ')
const share = (part: number | null, whole: number | null) => (part == null || whole == null || whole <= 0 ? null : clampPercent((part / whole) * 100))

/** The readings behind the infrastructure part of the score: one bar each, its warning and alert lines as ticks. */
export function systemReadings(overview: OpsDashboardOverview | null | undefined, t: Translate): SystemReading[] {
  const sm = overview?.system_metrics ?? null
  const jobs = overview?.job_heartbeats ?? []
  const warn = t('common.warning')
  const crit = t('common.critical')
  const cpu = finite(sm?.cpu_usage_percent)
  const memory = finite(sm?.memory_usage_percent)
  const dbActive = finite(sm?.db_conn_active)
  const dbIdle = finite(sm?.db_conn_idle)
  const dbWaiting = finite(sm?.db_conn_waiting)
  const dbMax = finite(sm?.db_max_open_conns)
  const dbOpen = dbActive == null || dbIdle == null ? null : dbActive + dbIdle
  const redisTotal = finite(sm?.redis_conn_total)
  const redisIdle = finite(sm?.redis_conn_idle)
  const redisSize = finite(sm?.redis_pool_size)
  const goroutines = finite(sm?.goroutine_count)
  const goroutineTop = Math.max(GOROUTINE_SCALE, niceCeil((goroutines ?? 0) * 1.1))
  const failing = jobs.filter(jobFailing).length

  const pool = (ok: boolean | null | undefined, usage: number | null): Pick<SystemReading, 'value' | 'share' | 'tone'> => {
    if (ok === false) return { value: t('admin.ops.systemDown'), share: 100, tone: 'crit' }
    if (usage != null) return { value: `${usage.toFixed(0)}%`, share: usage, tone: usageTone(usage, 70, 90) }
    if (ok === true) return { value: t('admin.ops.ok'), share: 0, tone: 'good' }
    return { value: '—', share: 0, tone: 'unknown' }
  }

  // Within its lines a reading names them; past one, only that one.
  const lines = (tone: MeterTone, warnAt: string, critAt: string) => (tone === 'crit' ? critAt : tone === 'warn' ? warnAt : `${warn} ${warnAt} · ${crit} ${critAt}`)
  const cpuTone = usageTone(cpu, 80, 95)
  const goroutineTone = usageTone(goroutines, GOROUTINES_WARN, GOROUTINES_CRIT)

  const readings: SystemReading[] = [
    {
      key: 'cpu',
      label: 'CPU',
      value: cpu == null ? '—' : `${cpu.toFixed(1)}%`,
      share: cpu ?? 0,
      tone: cpuTone,
      ticks: [80, 95],
      note: cpu == null ? '' : lines(cpuTone, '80%', '95%')
    },
    {
      key: 'memory',
      label: t('admin.ops.memory'),
      value: memory == null ? '—' : `${memory.toFixed(1)}%`,
      share: memory ?? 0,
      tone: usageTone(memory, 85, 95),
      ticks: [85, 95],
      note: sm?.memory_used_mb == null || sm?.memory_total_mb == null ? '' : `${formatMemorySizeMB(sm.memory_used_mb)} / ${formatMemorySizeMB(sm.memory_total_mb)}`
    },
    {
      key: 'db',
      label: t('admin.ops.db'),
      ...pool(sm?.db_ok, share(dbOpen, dbMax)),
      ticks: [70, 90],
      span: dbMax == null ? undefined : `0 – ${dbMax}`,
      hint: t('admin.ops.tooltips.db'),
      note: joined([
        dbActive != null && `${t('admin.ops.active')} ${dbActive}`,
        dbIdle != null && `${t('admin.ops.idle')} ${dbIdle}`,
        dbWaiting != null && `${t('admin.ops.waiting')} ${dbWaiting}`
      ])
    },
    {
      key: 'redis',
      label: 'Redis',
      ...pool(sm?.redis_ok, share(redisTotal, redisSize)),
      ticks: [70, 90],
      span: redisSize == null ? undefined : `0 – ${redisSize}`,
      hint: t('admin.ops.tooltips.redis'),
      note: joined([
        redisTotal != null && redisIdle != null && `${t('admin.ops.active')} ${Math.max(redisTotal - redisIdle, 0)}`,
        redisIdle != null && `${t('admin.ops.idle')} ${redisIdle}`
      ])
    },
    {
      key: 'goroutines',
      label: t('admin.ops.goroutines'),
      value: formatWhole(goroutines),
      share: goroutines == null ? 0 : clampPercent((goroutines / goroutineTop) * 100),
      tone: goroutineTone,
      ticks: [GOROUTINES_WARN, GOROUTINES_CRIT].map((count) => clampPercent((count / goroutineTop) * 100)),
      span: `0 – ${formatWhole(goroutineTop)}`,
      hint: t('admin.ops.tooltips.goroutines'),
      note: joined([
        goroutineTone !== 'unknown' && (goroutineTone === 'good' ? `${warn} ${formatWhole(GOROUTINES_WARN)}` : lines(goroutineTone, formatWhole(GOROUTINES_WARN), formatWhole(GOROUTINES_CRIT))),
        sm?.concurrency_queue_depth != null && `${t('admin.ops.queue')} ${sm.concurrency_queue_depth}`
      ])
    },
    {
      key: 'jobs',
      label: t('admin.ops.jobs'),
      value: jobs.length ? `${jobs.length - failing} / ${jobs.length}` : '—',
      share: jobs.length ? ((jobs.length - failing) / jobs.length) * 100 : 0,
      tone: !jobs.length ? 'unknown' : failing ? 'warn' : 'good',
      ticks: [],
      hint: t('admin.ops.tooltips.jobs'),
      note: failing ? String(failing) : jobs.length ? `${warn} 0` : ''
    }
  ]
  return readings.map((reading) => ({ ...reading, state: reading.tone === 'crit' ? crit : reading.tone === 'warn' ? warn : undefined }))
}

/** What a tab says about the readings behind it: how many are past a line, and how bad the worst one is. */
export function toneMark(tones: MeterTone[]): { tone: 'warn' | 'crit'; text: string } | undefined {
  const flagged = tones.filter((tone) => tone === 'warn' || tone === 'crit')
  if (!flagged.length) return undefined
  return { tone: flagged.includes('crit') ? 'crit' : 'warn', text: String(flagged.length) }
}
