<template>
  <div class="ag-freshness" role="status" aria-live="polite">
    <template v-if="status.snapshot && status.hasObservation">
      <span>{{ t('monitorHealth.coverage', { time: stamp(status.snapshot.coverage.data_through) }) }}</span>
      <span v-if="status.stale" class="ag-status ag-status-warning">{{ status.statusError ? t('monitorHealth.failed') : t('monitorHealth.delayed') }}</span>
      <span v-if="!status.snapshot.coverage.coverage_complete || status.snapshot.coverage.bootstrap?.active" class="ag-status">{{ t('monitorHealth.backfill') }}<span v-if="status.snapshot.coverage.bootstrap?.active"> · {{ Math.round(status.snapshot.coverage.bootstrap.progress_percent) }}%</span></span>
      <details>
        <summary>{{ t('monitorHealth.notes') }}</summary>
        <p>{{ t('monitorHealth.details', {
          time: stamp(status.snapshot.coverage.computed_at),
          min: status.snapshot.health.minimum_sample,
          interval: status.interval
        }) }}</p>
      </details>
    </template>
    <span v-else-if="status.loading">{{ t('monitorHealth.loading') }}</span>
    <span v-else>{{ status.statusError ? t('monitorHealth.unavailable') : status.monitorEnabled ? t('monitorHealth.noData') : t('monitorHealth.disabled') }}</span>
    <span v-if="!status.hasObservation && status.snapshot?.coverage.bootstrap?.active" class="ag-status">{{ t('monitorHealth.backfill') }} · {{ Math.round(status.snapshot.coverage.bootstrap.progress_percent) }}%</span>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useModelStatusStore } from '@/stores/modelStatus'
const { t, locale } = useI18n()
const status = useModelStatusStore()
function stamp(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? t('monitorHealth.noTime') : new Intl.DateTimeFormat(locale.value, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }).format(date)
}
</script>
