<template>
  <div class="ag-model-health">
    <span class="ag-status" :class="`ag-status-${state}`" :title="observationTitle">{{ label }}</span>
    <small v-if="!compact">{{ details }}</small>
    <RouterLink v-if="groupId" :to="{ path: '/monitor', query: { group: String(groupId), platform, model: `${platform}\u0000${model}` } }" class="text-xs underline underline-offset-4">{{ t('monitorHealth.groupLink') }}</RouterLink>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useModelStatusStore } from '@/stores/modelStatus'
const { t, locale } = useI18n()
const props = defineProps<{ platform: string; model: string; compact?: boolean; groupId?: number }>()
const status = useModelStatusStore()
const row = computed(() => status.findModel(props.platform, props.model))
const state = computed(() => status.stale || status.statusError ? 'unknown' : row.value?.health.overall || 'unknown')
const observationTitle = computed(() => {
  if (!status.hasObservation || !status.snapshot) return details.value
  const time = new Date(status.snapshot.coverage.data_through).toLocaleString(locale.value, { timeZoneName: 'short' })
  return [details.value, t('monitorHealth.coverage', { time })].join(' · ')
})
const label = computed(() => t(`monitorHealth.${state.value}`))
const details = computed(() => {
  if (!status.monitorEnabled) return t('monitorHealth.off')
  if (status.statusError) return t('monitorHealth.fetchFailed')
  if (status.stale) return t('monitorHealth.stale')
  if (!row.value) return t('monitorHealth.noRecent')
  const r = row.value
  return [
    status.filter.groupIds.length ? t('monitorHealth.selected') : t('monitorHealth.all'),
    t('monitorHealth.hidden'),
    r.health.overall === 'unknown' && t('monitorHealth.minimum', { count: r.health.minimum_sample }),
    r.metrics.ttft.p50_ms == null ? t('monitorHealth.noLatency')
      : t('monitorHealth.latency', { seconds: (r.metrics.ttft.p50_ms / 1000).toFixed(2) }),
    typeof r.metrics.error_rate === 'number' && t('monitorHealth.errors', { percent: (r.metrics.error_rate * 100).toFixed(1) }),
  ].filter(Boolean).join(' · ')
})
</script>
