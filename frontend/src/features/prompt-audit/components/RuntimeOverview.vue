<template>
  <section aria-labelledby="prompt-runtime-title" class="runtime border-b border-gray-200 py-6 dark:border-dark-700/60">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="prompt-runtime-title" class="text-base font-semibold text-gray-950 dark:text-white">
          {{ t('admin.promptAudit.runtime.title') }}
        </h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-dark-300">
          {{ t('admin.promptAudit.runtime.description') }}
        </p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="$emit('refresh')">
        {{ t('admin.promptAudit.actions.refresh') }}
      </button>
    </div>

    <div v-if="error" role="alert" class="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">
      {{ error }}
    </div>
    <div v-else-if="loading && !runtime" class="mt-5 runtime-summary" aria-busy="true">
      <div v-for="index in 6" :key="index" class="h-16 animate-pulse rounded-xl bg-gray-100 dark:bg-dark-800" />
    </div>
    <template v-else-if="runtime">
      <dl class="runtime-summary mt-5" :aria-busy="loading">
        <div v-for="item in statusItems" :key="item.label">
          <dt class="text-xs text-gray-500 dark:text-dark-400">{{ item.label }}</dt>
          <dd class="flex flex-wrap gap-x-2 gap-y-1 text-sm font-semibold tabular-nums">
            <span v-for="(part, index) in item.parts" :key="index" class="min-w-0">
              <span v-if="item.dot" aria-hidden="true" class="mr-1 inline-block h-2 w-2 rounded-full" :class="item.dot" />
              {{ part }}
            </span>
          </dd>
        </div>
      </dl>

      <p class="mt-4 flex flex-wrap gap-x-2 text-sm">
        <span>{{ t('admin.promptAudit.runtime.latest') }}</span>
        <time v-if="runtime.last_processed_at" :datetime="runtime.last_processed_at">{{ formatDate(runtime.last_processed_at) }}</time>
        <span v-else>{{ t('admin.promptAudit.common.never') }}</span>
      </p>
      <p v-if="runtime.last_error_code || runtime.last_error_message" class="mt-1 text-sm text-red-600 dark:text-red-300">
        <strong v-if="runtime.last_error_code">{{ runtime.last_error_code }}</strong>
        {{ runtime.last_error_message }}
      </p>
      <ul v-if="Object.keys(runtime.endpoints).length" class="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <li v-for="(probe, id) in runtime.endpoints" :key="id" class="flex flex-wrap gap-x-2">
          <span>{{ id }}</span>
          <strong :class="probe.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'">{{ statusText(probe.status) }}</strong>
          <span class="tabular-nums">{{ formatCount(probe.latency_ms) }} ms</span>
        </li>
      </ul>

      <template v-if="guardMetricItems.length">
        <h3 class="mb-2 mt-5 text-sm font-semibold">{{ t('admin.promptAudit.runtime.guardMetrics') }}</h3>
        <ReadingGrid :items="guardMetricItems" />
      </template>
      <details class="mt-4">
        <summary class="cursor-pointer text-sm font-medium">{{ t('admin.promptAudit.runtime.details') }}</summary>
        <h3 class="mb-2 mt-3 text-sm font-semibold">{{ t('admin.promptAudit.runtime.jobs') }}</h3>
        <ReadingGrid :items="queueItems" :columns="3" />
        <h3 class="mb-2 mt-5 text-sm font-semibold">{{ t('admin.promptAudit.runtime.delivery') }}</h3>
        <ReadingGrid :items="deliveryItems" />
      </details>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ReadingGrid from '@/components/common/ReadingGrid.vue'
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

function pair(value: number, total: number) {
  return [String(value), `/ ${total}`]
}

const statusItems = computed(() => {
  const runtime = props.runtime
  if (!runtime) return []
  return [
    { label: t('admin.promptAudit.runtime.process'), parts: [statusText(runtime.process_status)], dot: statusDot(runtime.process_status) },
    { label: t('admin.promptAudit.runtime.mode'), parts: [t(`admin.promptAudit.mode.${runtime.effective_mode}`)] },
    { label: t('admin.promptAudit.runtime.version'), parts: pair(runtime.active_config_version, runtime.expected_config_version) },
    { label: t('admin.promptAudit.runtime.workers'), parts: pair(runtime.worker_active, runtime.worker_total) },
    { label: t('admin.promptAudit.runtime.queue'), parts: pair(runtime.queue.active, runtime.queue_capacity) },
    { label: t('admin.promptAudit.runtime.dependencies'), parts: [
      `${t('admin.promptAudit.runtime.database')} ${statusText(runtime.database_status)}`,
      `Redis ${statusText(runtime.redis_status)}`,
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

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value))
}

function statusDot(status: string): string {
  if (status === 'running') return 'bg-emerald-500'
  if (status === 'disabled') return 'bg-gray-400'
  if (status === 'degraded') return 'bg-amber-500'
  return 'bg-red-500'
}
</script>

<style scoped>
.runtime {
  container-type: inline-size;
  overflow-wrap: anywhere;
}
.runtime-summary {
  display: grid;
  gap: var(--ag-g-15);
  grid-template-columns: minmax(0, 1fr);
}
.runtime-summary > div {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 2;
  row-gap: var(--ag-g-4);
  padding-block-start: var(--ag-g-9);
  border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent);
}
.runtime-summary dt { text-wrap: balance; }
.runtime-summary dd { align-content: start; }
@container (min-width: 18rem) {
  .runtime-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (min-width: 34rem) {
  .runtime-summary { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 70rem) {
  .runtime-summary { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
</style>
