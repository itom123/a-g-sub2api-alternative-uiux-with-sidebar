<template>
  <!-- How steady the account has been over thirty days, then the last seven days against the seven before on one scale. The
       page above is set to another range, so the title says the period (owner, 6 December: alone in the top-right corner it
       was "错位" against the figures below). -->
  <SetSection bare data-testid="account-consistency" :title="`${t('accountInsights.consistency.title')} · ${t('accountInsights.runway.bases.rolling30')}`">
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <div v-else-if="summary" class="ag-rooms" style="--ag-rooms: 1">
      <!-- Eight figures with the thirty days' totals, six without them: full rows either way. -->
      <dl class="ag-rooms ag-figures account-consistency-metrics" data-pair :style="{ '--ag-rooms': metrics.length % 4 ? 3 : 4 }">
        <div v-for="metric in metrics" :key="metric.key" :data-testid="`consistency-${metric.key}`">
          <dt>{{ metric.label }}</dt>
          <dd :title="metric.exact && `${metric.label}: ${metric.exact}`"><GlitchValue :value="metric.value" /></dd>
        </div>
      </dl>
      <ul class="ag-rooms account-bars" data-stack style="--ag-rooms: 2" data-testid="consistency-rhythm" :aria-label="t('accountInsights.consistency.sevenDayTrend')">
        <li v-for="row in rhythm" :key="row.key" :data-rhythm="row.key">
          <span class="account-bar-name">{{ row.label }}</span><span class="account-bar-value" :title="row.exact"><GlitchValue :value="row.value" /></span>
          <span class="ag-usage-meter" aria-hidden="true"><span :style="{ width: `${row.share * 100}%` }" /></span>
        </li>
      </ul>
    </div>
    <div v-else class="ag-room-state"><EmptyState compact :title="t('accountInsights.consistency.noData')" /></div>
  </SetSection>
</template>
<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { DashboardConsistency, DashboardRolling30d } from './types'
import { formatUsageCount, formatUsageInteger, formatUsageMoney } from '@/utils/usageDisplay'
import GlitchValue from '@/components/common/GlitchValue.vue'
const props = defineProps<{ summary: DashboardConsistency | null; rolling?: DashboardRolling30d | null; loading: boolean }>()
const { t } = useI18n()
const display = (value: number | null | undefined) => formatUsageCount(value)
// The exact figure, only where the shown one is shortened.
const exactOf = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) >= 1e4 ? formatUsageInteger(value) : undefined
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
    sevenDayTrend: t(`accountInsights.consistency.${summary.trend7d === 'no_data' ? 'noData' : summary.trend7d}`),
  }
  // The same thirty days' money and tokens open the strip; they used to be a card of their own beside four repeats.
  const totals = props.rolling ? [
    { key: 'spend', label: t('accountInsights.rolling.spend'), value: formatUsageMoney(props.rolling.actualCostUsd), exact: undefined },
    { key: 'tokens', label: t('accountInsights.rolling.tokens'), value: display(props.rolling.totalTokens), exact: exactOf(props.rolling.totalTokens) },
  ] : []
  return [...totals, ...Object.entries(values).map(([key, value]) => {
    const label = t(`accountInsights.consistency.${key}`)
    return { key, label, value, exact: exactOf((summary as unknown as Record<string, unknown>)[key === 'activeDays' ? 'activeDays30' : key]) }
  })]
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
    exact: exactOf(summary[key]),
    share: peak > 0 ? calls(summary[key]) / peak : 0,
  }))
})
</script>

<style scoped>
/* "Calls per active day" keeps to one line in a quarter of a narrow frame, so the figures of a row stand on one line. */
:root body .account-consistency-metrics > div:not(#ag):not(#ag) { padding-inline: var(--ag-space-03); }
</style>
