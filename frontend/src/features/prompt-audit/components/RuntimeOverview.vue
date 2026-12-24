<template>
  <!-- Is it running, what has it let through, and how full is the queue: readings in equal rooms, the counters of every
       queue state behind one fold. -->
  <SetSection bare :level="2" :title="t('admin.promptAudit.runtime.title')">
    <template #left>
      <time v-if="runtime?.last_processed_at" class="ag-title-word" :datetime="runtime.last_processed_at" :title="`${t('admin.promptAudit.runtime.latest')} ${formatDateTime(runtime.last_processed_at)}`">{{ t('admin.promptAudit.runtime.latestAgo', { time: formatRelativeTime(runtime.last_processed_at) }) }}</time>
      <span v-else-if="runtime" class="ag-title-word">{{ t('admin.promptAudit.runtime.latestNever') }}</span>
    </template>
    <template #right><RefreshButton :loading="loading" :label="t('admin.promptAudit.actions.refresh')" @refresh="$emit('refresh')" /></template>

    <EmptyState v-if="error" role="alert" :title="error" retry @retry="$emit('refresh')" />
    <PageLoading v-else-if="loading && !runtime" />
    <div v-else-if="runtime" class="ag-sections" :aria-busy="loading">
      <p v-if="runtime.last_error_code || runtime.last_error_message" class="runtime-fault runtime-line" role="alert">
        <strong v-if="runtime.last_error_code">{{ runtime.last_error_code }}</strong> {{ runtime.last_error_message }}
      </p>
      <dl class="ag-rooms ag-figures runtime-figures" data-words data-pair style="--ag-rooms: 3">
        <div v-for="item in statusItems" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd :data-tone="item.tone">
            <span v-for="(part, index) in item.parts" :key="index" :class="{ 'runtime-part': item.joined }" :data-tone="part.tone">{{ part.text }}<template v-if="index < item.parts.length - 1"><span v-if="item.joined" class="runtime-joint">&nbsp;· </span><template v-else>{{ ' ' }}</template></template></span>
          </dd>
        </div>
      </dl>
      <ul v-if="Object.keys(runtime.endpoints).length" class="runtime-nodes">
        <li v-for="(probe, id) in runtime.endpoints" :key="id">
          <span>{{ id }}</span>
          <strong :data-tone="probe.ok ? undefined : 'crit'">{{ statusText(probe.status) }}</strong>
          <span>{{ formatCount(probe.latency_ms) }} ms</span>
        </li>
      </ul>
      <SetSection v-if="guardMetricItems.length" bare :title="t('admin.promptAudit.runtime.guardMetrics')">
        <dl class="ag-rooms ag-figures runtime-figures" data-words data-pair style="--ag-rooms: 4">
          <div v-for="item in guardMetricItems" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div>
        </dl>
      </SetSection>
      <details class="runtime-more">
        <summary>{{ t('admin.promptAudit.runtime.details') }}<Icon name="chevronDown" size="sm" aria-hidden="true" /></summary>
        <div class="ag-sections">
        <SetSection bare :title="t('admin.promptAudit.runtime.jobs')">
          <dl class="ag-rooms ag-figures runtime-figures" data-words data-pair style="--ag-rooms: 3">
            <div v-for="item in queueItems" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div>
          </dl>
        </SetSection>
        <SetSection bare :title="t('admin.promptAudit.runtime.delivery')">
          <dl class="ag-rooms ag-figures runtime-figures" data-words data-pair style="--ag-rooms: 4">
            <div v-for="item in deliveryItems" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div>
          </dl>
        </SetSection>
        </div>
      </details>
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime, formatRelativeTime } from '@/utils/format'
import type { PromptAuditRuntime } from '../types'

const props = defineProps<{ runtime: PromptAuditRuntime | null; loading: boolean; error: string }>()
defineEmits<{ (event: 'refresh'): void }>()
const { t, te, locale } = useI18n()

const countFormatter = computed(() => new Intl.NumberFormat(locale.value))
function formatCount(value: number) {
  return countFormatter.value.format(value)
}

function statusText(status: string) {
  if (status === 'ok') return t('admin.promptAudit.runtime.ok')
  const key = `admin.promptAudit.status.${status}`
  return te(key) ? t(key) : status
}

type Tone = 'warn' | 'crit' | undefined
interface Part { text: string; tone?: Tone }
const pair = (value: string | number, total: string | number): Part[] => [{ text: String(value) }, { text: `/ ${total}` }]
const healthy = (status: string): Tone => (status === 'ok' ? undefined : 'crit')

const statusItems = computed<Array<{ label: string; tone?: Tone; joined?: boolean; parts: Part[] }>>(() => {
  const runtime = props.runtime
  if (!runtime) return []
  const behind = runtime.active_config_version !== runtime.expected_config_version
  return [
    { label: t('admin.promptAudit.runtime.process'), tone: statusTone(runtime.process_status), parts: [{ text: statusText(runtime.process_status) }] },
    { label: t('admin.promptAudit.runtime.mode'), parts: [{ text: t(`admin.promptAudit.mode.${runtime.effective_mode}`) }] },
    { label: t('admin.promptAudit.runtime.version'), tone: behind ? 'warn' : undefined, parts: pair(runtime.active_config_version, runtime.expected_config_version) },
    { label: t('admin.promptAudit.runtime.workers'), parts: pair(formatCount(runtime.worker_active), formatCount(runtime.worker_total)) },
    { label: t('admin.promptAudit.runtime.queue'), parts: pair(formatCount(runtime.queue.active), formatCount(runtime.queue_capacity)) },
    { label: t('admin.promptAudit.runtime.dependencies'), joined: true, parts: [
      { text: `${t('admin.promptAudit.runtime.database')} ${statusText(runtime.database_status)}`, tone: healthy(runtime.database_status) },
      { text: `Redis ${statusText(runtime.redis_status)}`, tone: healthy(runtime.redis_status) },
    ] },
  ]
})

const guardMetricItems = computed(() => {
  const metrics = props.runtime?.guard_metrics
  if (!metrics) return []
  return [
    { label: t('admin.promptAudit.metrics.total'), value: formatCount(metrics.total) },
    { label: t('admin.promptAudit.metrics.allowed'), value: formatCount(metrics.allowed) },
    { label: t('admin.promptAudit.metrics.flagged'), value: formatCount(metrics.flagged) },
    { label: t('admin.promptAudit.metrics.blocked'), value: formatCount(metrics.blocked) },
    { label: t('admin.promptAudit.metrics.unavailable'), value: formatCount(metrics.unavailable) },
    { label: t('admin.promptAudit.metrics.timeouts'), value: formatCount(metrics.timeouts) },
    { label: t('admin.promptAudit.metrics.failovers'), value: formatCount(metrics.failovers) },
    { label: t('admin.promptAudit.runtime.latency'), value: metrics.latency_p95_ms != null ? `${formatCount(metrics.latency_p95_ms)} ms` : '—' },
  ]
})

const queueItems = computed(() => {
  const queue = props.runtime?.queue
  if (!queue) return []
  return [
    { label: t('admin.promptAudit.runtime.staging'), value: formatCount(queue.staging) },
    { label: t('admin.promptAudit.runtime.queued'), value: formatCount(queue.queued) },
    { label: t('admin.promptAudit.runtime.processing'), value: formatCount(queue.processing) },
    { label: t('admin.promptAudit.runtime.retry'), value: formatCount(queue.retry) },
    { label: t('admin.promptAudit.runtime.done'), value: formatCount(queue.done) },
    { label: t('admin.promptAudit.runtime.failed'), value: formatCount(queue.failed) },
  ]
})

const deliveryItems = computed(() => {
  const runtime = props.runtime
  if (!runtime) return []
  return [
    { label: t('admin.promptAudit.runtime.enqueued'), value: formatCount(runtime.enqueued_total) },
    { label: t('admin.promptAudit.runtime.dropped'), value: formatCount(runtime.dropped_total) },
    { label: t('admin.promptAudit.runtime.processed'), value: formatCount(runtime.processed_total) },
    { label: t('admin.promptAudit.runtime.failed'), value: formatCount(runtime.failed_total) },
  ]
})


function statusTone(status: string): Tone {
  if (status === 'running' || status === 'disabled') return undefined
  return status === 'degraded' ? 'warn' : 'crit'
}
</script>

<style scoped>
:root body .runtime-fault:not(#ag), :root body :is(.runtime-figures, .runtime-nodes) [data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .runtime-figures [data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
.runtime-figures [data-tone]::before { content: '▲ '; }
:root body .runtime-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; overflow-wrap: anywhere; }
.runtime-nodes { margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); list-style: none; }
:root body .runtime-nodes > li:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr) auto 80px; align-items: center; column-gap: var(--ag-space-05); min-height: var(--ag-control); padding-block: var(--ag-space-03); font-variant-numeric: tabular-nums; }
:root body .runtime-nodes > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.runtime-nodes > li > :first-child { overflow-wrap: anywhere; }
.runtime-nodes > li > :last-child { text-align: right; }
.runtime-nodes strong[data-tone]::before { content: '▲ '; }
.runtime-more > .ag-sections { border-top: 1px solid var(--ag-wall) !important; }
@media (max-width: 767px) {
  :root body .runtime-figures[data-words] dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); }
  /* Two services take two lines; no dot is left hanging at the end of the first. */
  .runtime-part { display: block; }
  .runtime-joint { display: none; }
}
:root body .runtime-more > summary:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); padding: 0 var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-body); font-weight: 400; list-style: none; cursor: pointer; }
:root body .runtime-more > summary:not(#ag):not(#ag)::before { content: none; }
:root body .runtime-more > summary:hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .runtime-more > summary:focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
.runtime-more[open] > summary > svg { transform: rotate(180deg); }
</style>
