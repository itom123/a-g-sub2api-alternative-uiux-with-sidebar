<template>
  <span v-if="maintenance" class="monitor-paused">{{ t('monitorCommon.maintenancePaused') }}</span>
  <StatusCells v-else :cells="cells" :label="said" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MonitorTimelinePoint } from '@/api/channelMonitor'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import StatusCells from './StatusCells.vue'
import { monitorState, type StatusCell } from './statusCells'

const props = withDefaults(defineProps<{
  buckets?: MonitorTimelinePoint[]
  countdownSeconds: number
  length?: number
  maintenance?: boolean
}>(), {
  buckets: () => [],
  length: 60,
  maintenance: false,
})

const { t } = useI18n()
const { statusLabel, formatLatency, formatRelativeTime } = useChannelMonitorFormat()

const cells = computed<StatusCell[]>(() => {
  // Real points come newest-first; the rightmost cell is "now". Empty cells fill the left, so every monitor of the page
  // has the same number of cells however young it is.
  const real = [...(props.buckets ?? [])].slice(0, props.length).reverse()
  const padding = Array.from({ length: Math.max(0, props.length - real.length) }, (): StatusCell => ({ state: 'none', lines: [t('monitorCommon.notChecked')] }))
  return [...padding, ...real.map((point): StatusCell => ({
    state: monitorState(point.status),
    lines: [formatRelativeTime(point.checked_at), [statusLabel(point.status), point.latency_ms == null ? '' : `${formatLatency(point.latency_ms)} ms`].filter(Boolean).join(' · ')],
  }))]
})
/** The strip in one sentence. */
const said = computed(() => {
  const count = (state: StatusCell['state']) => cells.value.filter(cell => cell.state === state).length
  return t('monitorCommon.historySaid', { n: props.length, ok: count('ok'), warn: count('warn'), bad: count('bad'), none: count('none') })
})
</script>

<style scoped>
:root body .monitor-paused:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: 24px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
</style>
