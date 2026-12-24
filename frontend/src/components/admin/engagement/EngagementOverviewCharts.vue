<template>
  <!-- Twins: who will top up, and how everyone is. Each room is a title, a picture and its figures on one floor line. The
       horizon's two choices stand on either side of the curve's name. -->
  <div class="ag-rooms" data-stack>
    <section class="ag-section" data-testid="engagement-forecast-chart" aria-labelledby="engagement-curve-title">
      <TitleCard :level="2" plain title-id="engagement-curve-title" :title="t('engagement.overview.curve')">
        <template v-for="(days, side) in ({ left: 7, right: 30 } as const)" :key="side" #[side]>
          <button v-if="overview.customers.length" type="button" class="engagement-horizon" :aria-pressed="horizon === days" :aria-label="`${t('engagement.overview.horizon')} · ${t('engagement.overview.days', { count: days })}`" :data-testid="`engagement-horizon-${days}`" @click="horizon = days">{{ t('engagement.overview.days', { count: days }) }}</button>
        </template>
      </TitleCard>
      <template v-if="overview.customers.length">
        <div class="engagement-plot"><Line :data="chart" :options="options" :aria-label="t('engagement.overview.curve')" role="img" /></div>
        <dl class="ag-rooms ag-figures" style="--ag-rooms: 1" aria-live="polite" :title="t('engagement.overview.curveNote')">
          <div><dt>{{ t('engagement.overview.curveTotal', { days: horizon }) }}</dt><dd data-testid="engagement-curve-total">{{ t('engagement.people', { count: expected.toFixed(1) }) }}</dd></div>
        </dl>
      </template>
      <!-- Its place is the plot's, so the resting axis stands clear of the frame's line. -->
      <div v-else class="engagement-plot engagement-plot-empty"><EmptyState compact shape="plot" :title="t('engagement.overview.noForecast')" :description="t('engagement.overview.noForecastNote')" /></div>
    </section>

    <section class="ag-section" aria-labelledby="engagement-states-title" data-testid="engagement-distribution">
      <TitleCard :level="2" plain title-id="engagement-states-title" :title="t('engagement.overview.distribution')" />
      <ul class="engagement-states">
        <li v-for="state in states" :key="state.condition">
          <span class="badge" :class="conditionBadge(state.condition)">{{ t(`engagement.conditions.${state.condition}`) }}</span>
          <span class="ag-meter" aria-hidden="true"><span class="ag-meter-track"><span class="ag-meter-fill" :style="{ width: `${state.share * 100}%` }" /></span></span>
          <strong>{{ state.count }}</strong>
          <span>{{ percent(state.share) }}</span>
        </li>
      </ul>
      <dl class="ag-rooms ag-figures" style="--ag-rooms: 2">
        <div><dt>{{ t('engagement.overview.active7') }}</dt><dd>{{ t('engagement.people', { count: overview.summary.active_7d }) }}</dd></div>
        <div><dt>{{ t('engagement.overview.expectedActive') }}</dt><dd>{{ t('engagement.people', { count: overview.summary.expected_active.toFixed(1) }) }}</dd></div>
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
import TitleCard from '@/components/common/TitleCard.vue'
import type { EngagementOverview } from '@/api/admin/engagement'
import { conditionBadge, conditionBreakdown, cumulativeTopups, percent, pinTicks } from './engagement'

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
const options = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false },
  plugins: { legend: { display: false }, tooltip: { callbacks: { label: (item: { parsed: { y: number | null } }) => `${t('engagement.overview.expectedCustomers')}: ${t('engagement.people', { count: (item.parsed.y ?? 0).toFixed(1) })}` } } },
  scales: {
    y: { beginAtZero: true, ticks: { maxTicksLimit: 5, callback: (value: string | number) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 }) } },
    x: { grid: { display: false }, ...pinTicks(horizon.value === 7 ? [0, 2, 4, 6] : [0, 10, 19, 29]) },
  },
}))
</script>

<style scoped>
/* The air of every plot: 8px under the title, a room's at the sides and the foot. What it comes to stands on its own floor. */
.engagement-plot { position: relative; min-width: 0; min-height: 288px; padding: var(--ag-space-03) var(--ag-pad-room) var(--ag-pad-room); }
:root body :is(.engagement-plot, .engagement-states) + .ag-figures:not(#ag) { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.engagement-plot > :deep(canvas) { position: absolute; }
.engagement-plot-empty { display: flex; flex-direction: column; }
.engagement-plot-empty > * { flex: 1; }
/* The chosen horizon wears the mark of every chosen view: the zone's bar on its head, its word in bold. */
:root body .engagement-horizon:not(#ag) { position: relative; width: 100%; min-height: var(--ag-band); padding: 0 var(--ag-space-03); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .engagement-horizon[aria-pressed='true']:not(#ag) { font-weight: 600; color: var(--ag-ink) !important; }
.engagement-horizon[aria-pressed='true']::before { content: ''; position: absolute; inset: 0 0 auto; height: var(--ag-line-selected); background: var(--ag-zone); }
:root body .engagement-horizon:hover:not(#ag) { text-decoration: underline; text-underline-offset: 5px; }
:root body .engagement-horizon:focus-visible:not(#ag) { outline: 2px solid var(--ag-ink); outline-offset: -5px; }
/* One line per state: its name at the left wall, its share at the right, the bars on one scale between them. The names are as
   wide as the longest in this language and the bars have the rest. */
.engagement-states { display: grid; grid-template-columns: max-content minmax(0, 1fr) repeat(2, max-content); align-content: space-between; column-gap: var(--ag-space-05); margin: 0; padding: var(--ag-space-03) var(--ag-pad-room) var(--ag-pad-room); list-style: none; }
.engagement-states > li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: var(--ag-control); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; }
/* Marks of three widths stand on one axis, so the six names keep one left edge. */
:root body .engagement-states .badge:not(#ag):not(#ag) { display: grid; grid-template-columns: 10px minmax(0, 1fr); justify-content: start; font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); }
.engagement-states .badge::before { justify-self: center; }
.engagement-states > li > :nth-child(n + 3) { text-align: right; }
:root body .engagement-states > li > :last-child:not(#ag) { font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) { .engagement-plot { min-height: 240px; } }
</style>
