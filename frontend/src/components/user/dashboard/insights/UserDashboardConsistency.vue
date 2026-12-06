<template>
  <section class="card account-card account-consistency min-w-0" data-testid="account-consistency">
    <!-- The subtitle sits under the title (owner, 6 December: alone in the top-right corner it was "错位" against the
         figures below), and the 7-day bars run on the figures' own four columns (ag-system.css, account consistency). -->
    <header class="account-section-head">
      <div>
        <h3 class="account-section-title">{{ t('accountInsights.consistency.title') }}</h3>
        <p class="account-section-meta">{{ t('accountInsights.consistency.subtitle') }}</p>
      </div>
    </header>
    <LoadingSpinner v-if="loading" class="mx-auto" />
    <template v-else-if="summary">
      <div class="account-consistency-metrics account-metric-strip">
        <div v-for="metric in metrics" :key="metric.key" class="account-metric account-metric-plain" :data-testid="`consistency-${metric.key}`">
          <p class="account-metric-label">{{ metric.label }}</p>
          <p class="account-metric-value" :title="metric.exact" :aria-label="metric.exact"><GlitchValue :value="metric.value" /></p>
        </div>
      </div>
      <!-- The last 7 days against the 7 before, as bars on one scale: the card ends in information, not blank space. -->
      <div class="account-share" data-testid="consistency-rhythm">
        <p class="account-control-label">{{ t('accountInsights.consistency.sevenDayTrend') }}</p>
        <div class="account-share-rows">
          <div v-for="row in rhythm" :key="row.key" class="account-share-row account-share-row-count" :data-rhythm="row.key">
            <span class="account-share-name" :title="row.label">{{ row.label }}</span>
            <div class="ag-usage-meter" style="margin: 0" aria-hidden="true"><span :style="{ width: `${row.share * 100}%` }" /></div>
            <span class="account-share-value" :title="row.exact"><GlitchValue :value="row.value" /></span>
          </div>
        </div>
      </div>
    </template>
    <EmptyState v-else :title="t('accountInsights.consistency.noData')" />
  </section>
</template>
<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { DashboardConsistency } from './types'
import { formatUsageCount, formatUsageInteger } from '@/utils/usageDisplay'
import GlitchValue from '@/components/common/GlitchValue.vue'
const props = defineProps<{ summary: DashboardConsistency | null; loading: boolean }>()
const { t } = useI18n()
const display = (value: number | null | undefined) => formatUsageCount(value)
// The exact figure, only where the shown one is shortened.
const exactOf = (label: string, value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) >= 1e4 ? `${label}: ${formatUsageInteger(value)}` : undefined
const metrics = computed(() => {
  const summary = props.summary
  if (!summary) return []
  const activeRate = summary.activeDays30 == null || !Number.isFinite(summary.activeDays30) ? '—' : `${(summary.activeDays30 / 30 * 100).toFixed(1)}%`
  const values = {
    requests: display(summary.requests),
    activeDays: display(summary.activeDays30),
    activeRate,
    callsPerActiveDay: display(summary.callsPerActiveDay),
    tokensPerCall: display(summary.tokensPerCall),
    recentCalls: display(summary.recentCalls),
    priorCalls: display(summary.priorCalls),
    sevenDayTrend: t(`accountInsights.consistency.${summary.trend7d === 'no_data' ? 'noData' : summary.trend7d}`),
  }
  return Object.entries(values).map(([key, value]) => {
    const label = t(`accountInsights.consistency.${key}`)
    return { key, label, value, exact: exactOf(label, (summary as unknown as Record<string, unknown>)[key === 'activeDays' ? 'activeDays30' : key]) }
  })
})
const calls = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? 0 : Math.max(0, value)
const rhythm = computed(() => {
  const summary = props.summary
  if (!summary) return []
  const peak = Math.max(calls(summary.recentCalls), calls(summary.priorCalls))
  return (['recentCalls', 'priorCalls'] as const).map((key) => ({
    key,
    label: t(`accountInsights.consistency.${key}`),
    value: display(summary[key]),
    exact: exactOf(t(`accountInsights.consistency.${key}`), summary[key]),
    share: peak > 0 ? calls(summary[key]) / peak : 0,
  }))
})
</script>
<style scoped>
.account-consistency-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.account-consistency-metrics > div > p:first-child { min-height: 20px; }
.account-consistency-metrics > div > p:last-child { font-variant-numeric: proportional-nums; }
@media (min-width: 768px) { .account-consistency-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
