<template>
  <div class="ag-engagement-overview">
    <section class="card ag-engagement-panel" data-testid="engagement-forecast-chart" aria-labelledby="engagement-curve-title">
      <header class="ag-chart-head">
        <div class="ag-chart-head-copy">
          <h2 id="engagement-curve-title" class="ag-chart-title">{{ t('engagement.overview.curve') }}</h2>
          <p class="ag-chart-hint">{{ t('engagement.overview.curveHint') }}</p>
        </div>
        <div class="ag-segmented" role="group" :aria-label="t('engagement.overview.horizon')">
          <button v-for="days in [7, 30] as const" :key="days" type="button" :aria-pressed="horizon === days"
            :data-testid="`engagement-horizon-${days}`" @click="horizon = days">{{ t('engagement.overview.days', { count: days }) }}</button>
        </div>
      </header>
      <template v-if="overview.customers.length">
        <div class="ag-engagement-curve-summary" aria-live="polite">
          <strong data-testid="engagement-curve-total">{{ expected.toFixed(1) }}</strong>
          <span class="ag-engagement-muted">{{ t('engagement.overview.curveTotal', { days: horizon }) }}</span>
        </div>
        <div class="ag-engagement-overview-plot"><Line :data="chart" :options="options" :aria-label="t('engagement.overview.curve')" role="img" /></div>
        <p class="ag-engagement-footnote">{{ t('engagement.overview.curveNote') }}</p>
      </template>
      <EmptyState v-else compact shape="plot" :title="t('engagement.overview.noForecast')" />
    </section>

    <section class="card ag-engagement-panel" aria-labelledby="engagement-states-title" data-testid="engagement-distribution">
      <header class="ag-chart-head">
        <div class="ag-chart-head-copy">
          <h2 id="engagement-states-title" class="ag-chart-title">{{ t('engagement.overview.distribution') }}</h2>
          <p class="ag-chart-hint">{{ t('engagement.overview.coverage', { count: overview.customers.length }) }}</p>
        </div>
      </header>
      <ul class="ag-engagement-distribution">
        <li v-for="state in states" :key="state.condition" :data-tone="conditionTone(state.condition)">
          <div class="ag-engagement-distribution-label">
            <span><SignalIcon :aspect="conditionSignal(state.condition)" :label="t(`engagement.conditions.${state.condition}`)" aria-hidden="true" />{{ t(`engagement.conditions.${state.condition}`) }}</span>
            <span><strong>{{ state.count }}</strong><small>{{ percent(state.share) }}</small></span>
          </div>
          <div class="ag-engagement-state-meter" aria-hidden="true"><span :style="{ width: `${state.share * 100}%` }" /></div>
        </li>
      </ul>
      <dl class="ag-engagement-summary-pair">
        <div><dt>{{ t('engagement.overview.active7') }}</dt><dd>{{ overview.summary.active_7d }}</dd></div>
        <div><dt>{{ t('engagement.overview.expectedActive') }}</dt><dd>{{ overview.summary.expected_active.toFixed(1) }}</dd></div>
      </dl>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import EmptyState from '@/components/common/EmptyState.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import type { EngagementOverview } from '@/api/admin/engagement'
import { conditionBreakdown, conditionSignal, conditionTone, cumulativeTopups, percent } from './engagement'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

const props = defineProps<{ overview: EngagementOverview }>()
const { t } = useI18n()
const horizon = ref<7 | 30>(30)
const path = computed(() => cumulativeTopups(props.overview.customers, horizon.value))
const expected = computed(() => path.value.at(-1) ?? 0)
const states = computed(() => conditionBreakdown(props.overview.customers))
const chart = computed(() => ({
  labels: path.value.map((_, day) => t('engagement.overview.day', { day: day + 1 })),
  datasets: [{ label: t('engagement.overview.expectedCustomers'), data: path.value, fill: true, tension: 0.25, pointRadius: 0, pointHitRadius: 16 }],
}))
const options = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false },
  plugins: { legend: { display: false } },
  scales: {
    y: { beginAtZero: true, ticks: { maxTicksLimit: 5, callback: (value: string | number) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 }) } },
    x: { grid: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0 } },
  },
}
</script>
