<template>
  <!-- How the gateway itself is doing: its machine and pools now, then how fast requests were over the range. -->
  <dl v-for="row in readingRows" :key="row.columns" class="ag-rooms ops-readings" :data-count="row.columns" :data-pair="row.columns % 2 ? undefined : ''" :data-stack="row.columns % 2 ? '' : undefined" :style="{ '--ag-rooms': row.columns }" data-testid="ops-system">
    <OpsReading
      v-for="room in row.rooms"
      :key="room.key"
      :data-system="room.key"
      :data-testid="room.testid"
      :value-testid="room.testid && `${room.testid}-p90`"
      :note-testid="room.testid && `${room.testid}-scope`"
      :label="room.label"
      :hint="room.hint"
      :value="room.value"
      :share="room.share"
      :tone="room.tone"
      :ticks="room.ticks"
      :span="room.span"
      :state="room.state"
      :note="room.note"
      :door="room.key === 'jobs' && !fullscreen"
      @open="showJobsDetails = true"
    />
  </dl>

  <div class="ag-rooms" data-stack>
    <section v-for="ladder in ladders" :key="ladder.key" class="ag-plot-room" :data-ops-card="ladder.key" :data-testid="ladder.testid">
      <TitleCard :title="ladder.title">
        <template #right>
          <button v-if="ladder.open && !fullscreen" type="button" class="btn" aria-haspopup="dialog" @click="emit('openRequestDetails', ladder.open)">{{ t('admin.ops.requestDetails.details') }}</button>
        </template>
      </TitleCard>
      <OpsBars class="ops-fill" :rows="ladder.rows" />
      <p class="ops-foot" :data-testid="ladder.footTestid" :title="ladder.footHint">{{ ladder.foot }}</p>
    </section>
    <OpsLatencyChart :latency-data="latencyData" :loading="loadingLatency" :failed="failed" />
  </div>

  <BaseDialog :show="showJobsDetails" :title="t('admin.ops.jobs')" width="wide" @close="showJobsDetails = false">
    <EmptyState v-if="!jobs.length" compact :title="t('admin.ops.noData')" />
    <div v-else class="ag-sections">
      <table class="ops-jobs">
        <thead>
          <tr>
            <th scope="col">{{ t('admin.ops.jobs') }}</th>
            <th scope="col">{{ t('admin.ops.jobsTable.duration') }}</th>
            <th scope="col">{{ t('admin.ops.jobsTable.updated') }}</th>
            <th scope="col">{{ t('admin.ops.jobsTable.lastSuccess') }}</th>
            <th scope="col">{{ t('admin.ops.jobsTable.lastError') }}</th>
            <th scope="col">{{ t('admin.ops.result') }}</th>
          </tr>
        </thead>
        <tbody v-for="hb in jobs" :key="hb.job_name">
          <tr :data-job="hb.job_name">
            <th scope="row">{{ hb.job_name }}</th>
            <td :data-label="t('admin.ops.jobsTable.duration')">{{ hb.last_duration_ms != null ? `${formatWhole(hb.last_duration_ms)} ms` : '—' }}</td>
            <td :data-label="t('admin.ops.jobsTable.updated')">{{ clock(hb.updated_at) }}</td>
            <td :data-label="t('admin.ops.jobsTable.lastSuccess')">{{ clock(hb.last_success_at) }}</td>
            <td :data-label="t('admin.ops.jobsTable.lastError')"><span v-if="jobFailing(hb)" class="badge badge-danger">{{ clock(hb.last_error_at) }}</span><template v-else>{{ clock(hb.last_error_at) }}</template></td>
            <td :data-label="t('admin.ops.result')">{{ hb.last_result || '—' }}</td>
          </tr>
          <tr v-if="hb.last_error" class="ops-jobs-error"><td colspan="6">{{ hb.last_error }}</td></tr>
        </tbody>
      </table>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import type { OpsDashboardOverview, OpsLatencyHistogramResponse, OpsMetricThresholds } from '@/api/admin/ops'
import { formatNumber } from '@/utils/format'
import OpsBars, { type OpsBar } from './OpsBars.vue'
import OpsLatencyChart from './OpsLatencyChart.vue'
import OpsReading from './OpsReading.vue'
import type { MeterTone } from './OpsMeter.vue'
import type { OpsRequestDetailsPreset } from './OpsRequestDetailsModal.vue'
import { formatDateTime } from '../utils/opsFormatters'
import { buildLadder, clampPercent, formatWhole, GATEWAY_OVERHEAD_P90_WARN_MS, isFiniteNumber, jobFailing, systemReadings, ttftTone, type Ladder } from '../utils/opsReadings'

const props = defineProps<{
  overview?: OpsDashboardOverview | null
  thresholds?: OpsMetricThresholds | null
  latencyData: OpsLatencyHistogramResponse | null
  loadingLatency: boolean
  /** The distribution could not be read. */
  failed?: boolean
  fullscreen?: boolean
}>()
const emit = defineEmits<{ (e: 'openRequestDetails', preset: OpsRequestDetailsPreset): void }>()
const { t } = useI18n()

const showJobsDetails = ref(false)
const jobs = computed(() => props.overview?.job_heartbeats ?? [])
const clock = (ts?: string | null) => (ts && formatDateTime(ts)) || '—'

interface Room { key: string; label: string; value: string; share: number; tone: MeterTone; ticks: number[]; note: string; state?: string; span?: string; hint?: string; testid?: string }
const rooms = computed<Room[]>(() => {
  const list: Room[] = systemReadings(props.overview, t)
  const gateway = props.overview?.gateway_overhead
  if (!gateway) return list
  // Both on one scale, twice the warning line. Waiting for a client's upload is the client's time: it never warns.
  const at = (ms: number | null | undefined) => (isFiniteNumber(ms) ? clampPercent((ms / (GATEWAY_OVERHEAD_P90_WARN_MS * 2)) * 100) : 0)
  const slow = (gateway.p90_ms ?? 0) > GATEWAY_OVERHEAD_P90_WARN_MS
  const ms = (value: number | null | undefined) => (isFiniteNumber(value) ? `${formatWhole(value)} ms` : '—')
  const span = `0 – ${ms(GATEWAY_OVERHEAD_P90_WARN_MS * 2)}`
  list.push({
    key: 'gateway', testid: 'gateway-overhead', label: t('admin.ops.gatewayOverheadLabel'), value: ms(gateway.p90_ms), share: at(gateway.p90_ms),
    tone: gateway.p90_ms == null ? 'unknown' : slow ? 'warn' : 'good', ticks: [50], state: slow ? t('common.warning') : undefined,
    note: t('admin.ops.gatewayOverheadScope', { minutes: gateway.window_minutes }), hint: t('admin.ops.tooltips.gateway'), span
  })
  if (gateway.upload_p90_ms != null) {
    list.push({ key: 'upload', testid: 'gateway-upload', label: t('admin.ops.gatewayUploadLabel'), value: ms(gateway.upload_p90_ms), share: at(gateway.upload_p90_ms), tone: 'neutral', ticks: [], note: t('admin.ops.gatewayUploadScope'), hint: t('admin.ops.tooltips.upload'), span })
  }
  return list
})
/** Every row is full: eight readings are two rows of four, six are two of three, seven are four and three. */
const readingRows = computed(() => {
  const list = rooms.value
  if (list.length % 4 === 0) return [{ columns: 4, rooms: list }]
  if (list.length % 3 === 0) return [{ columns: 3, rooms: list }]
  return [{ columns: 4, rooms: list.slice(0, 4) }, { columns: 3, rooms: list.slice(4) }]
})

const bars = (ladder: Ladder, unit: string, testid?: string): OpsBar[] =>
  ladder.rows.map((row) => ({ key: row.key, label: row.label, value: row.text === '—' ? row.text : `${row.text} ${unit}`, share: row.share, tone: row.tone, ticks: ladder.ticks, testid: testid && `${testid}-${row.key}` }))
const extremes = (avg: number | null | undefined, max: number | null | undefined) => (isFiniteNumber(avg) || isFiniteNumber(max) ? `${t('admin.ops.avg')} ${formatWhole(avg)} ms · ${t('admin.ops.max')} ${formatWhole(max)} ms` : '—')

const ladders = computed(() => {
  const ov = props.overview
  const { duration, ttft, output_tps: tps } = ov ?? {}
  const percentiles = ['p50', 'p90', 'p95', 'p99'] as const
  return [
    {
      key: 'duration',
      title: t('admin.ops.latencyDuration'),
      open: { title: t('admin.ops.latencyDuration'), sort: 'duration_desc' } as OpsRequestDetailsPreset,
      rows: bars(buildLadder(percentiles.map((key) => ({ key, label: key.toUpperCase(), value: duration?.[`${key}_ms`] })), formatWhole), 'ms'),
      foot: extremes(duration?.avg_ms, duration?.max_ms)
    },
    {
      key: 'ttft',
      title: 'TTFT',
      open: { title: t('admin.ops.ttftLabel'), kind: 'success', sort: 'ttft_desc' } as OpsRequestDetailsPreset,
      rows: bars(buildLadder(percentiles.map((key) => ({ key, label: key.toUpperCase(), value: ttft?.[`${key}_ms`], tone: ttftTone(ttft?.[`${key}_ms`], props.thresholds) })), formatWhole, props.thresholds?.ttft_p99_ms_max), 'ms'),
      foot: extremes(ttft?.avg_ms, ttft?.max_ms)
    },
    {
      // Per-request output speed, slowest first: P5 and P10 are the slow tail. Not the system's throughput.
      key: 'output',
      testid: 'output-tps-card',
      footTestid: 'output-tps-samples',
      title: t('admin.ops.outputTps'),
      rows: bars(buildLadder([
        { key: 'p5', label: 'P5', value: tps?.p5 },
        { key: 'p10', label: 'P10', value: tps?.p10 },
        { key: 'p50', label: 'P50', value: tps?.p50 },
        { key: 'avg', label: t('admin.ops.avg'), value: tps?.avg }
      ], (value) => (isFiniteNumber(value) ? value.toFixed(1) : '—')), 'tok/s', 'output-tps'),
      footHint: t('admin.ops.tooltips.outputTps'),
      foot: tps == null ? '—' : t('admin.ops.outputTpsSamples', { count: formatNumber(tps.sample_count) })
    }
  ]
})
</script>

<style scoped>
.ops-fill { flex: 1; }
.ops-readings { margin: 0; }
@media (min-width: 768px) and (max-width: 1151px) { .ops-readings[data-count='4'] { --ag-rooms: 2 !important; } }
:root body .ops-foot:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 0 var(--ag-u); border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; font-size: var(--ag-type-caption); line-height: 20px; text-align: center; font-variant-numeric: tabular-nums; }
/* The jobs: name at the left wall, result at the right, one line each; an error stands under its job. */
.ops-jobs { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: var(--ag-type-caption); line-height: 20px; font-variant-numeric: tabular-nums; }
:root body .ops-jobs :is(th, td):not(#ag) { height: 48px; padding: 4px; border: 0 !important; background: transparent !important; font-weight: 400; text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
:root body .ops-jobs thead th:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-jobs tr > :first-child:not(#ag) { width: 28%; padding-inline-start: 24px; text-align: left; }
:root body .ops-jobs tr > :last-child:not(#ag) { width: 12%; padding-inline-end: 24px; text-align: right; }
:root body .ops-jobs tbody th:not(#ag) { font-weight: 600; }
:root body .ops-jobs tbody:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ops-jobs .ops-jobs-error > td:not(#ag) { height: auto; padding: 0 24px 12px; text-align: left; color: var(--ag-crit-ink) !important; }
@media (max-width: 767px) {
  .ops-jobs, .ops-jobs tbody { display: block; }
  .ops-jobs thead { display: none; }
  /* A job is its name, then four readings in two columns, its result, and its error across both. */
  .ops-jobs tbody > tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px var(--ag-u); padding: 12px var(--ag-u); }
  .ops-jobs tbody > tr.ops-jobs-error { padding-top: 0; }
  :root body .ops-jobs tbody > tr > :is(th, td):not(#ag):not(#ag) { width: auto; height: auto; padding: 0; text-align: left; }
  :root body .ops-jobs tbody > tr > :is(th, td:last-child):not(#ag):not(#ag) { grid-column: 1 / -1; }
  :root body .ops-jobs tbody > tr > th:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: 24px; }
  .ops-jobs td[data-label]::before { content: attr(data-label); display: block; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  :root body .ops-jobs tbody:first-of-type:not(#ag) { border-top: 0 !important; }
}
</style>
