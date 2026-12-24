<template>
  <!-- How far the figures can be trusted: the model and its backtest stand on the folded title, everything else inside. -->
  <section :aria-label="t('engagement.model.title')">
    <details class="engagement-model">
      <summary class="ag-title-card">
        <span class="ag-title-side"><span class="ag-title-word">{{ overview.model.version }}</span></span>
        <h2 data-plain>{{ t('engagement.model.title') }}<Icon name="chevronDown" size="sm" aria-hidden="true" /></h2>
        <span class="ag-title-side"><span class="ag-title-word" :class="{ 'engagement-worse': overview.model.backtest.predictions && overview.model.backtest.skill < 0 }">{{ calibration }}</span></span>
      </summary>
      <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" data-testid="engagement-model-fit">
        <div v-for="figure in figures" :key="figure.label"><dt>{{ figure.label }}</dt><dd>{{ figure.value }}</dd></div>
      </dl>
      <div class="ag-rooms" data-stack :style="{ '--ag-rooms': overview.model.topup.full ? 2 : 1 }">
        <SetSection bare :title="t('engagement.model.details')">
          <ul class="engagement-method">
            <li>{{ t('engagement.model.kept') }}</li>
            <li>{{ activityLine }}</li>
            <li>{{ spendLine }}</li>
            <li>{{ hazardLine }}</li>
            <li>{{ t('engagement.model.simulation', { paths: overview.paths }) }}</li>
          </ul>
        </SetSection>
        <SetSection v-if="overview.model.topup.full" bare :title="t('engagement.model.coefficientValue')">
          <FactList data-testid="engagement-coefficients" :columns="1" :facts="overview.model.topup.features.map((feature, index) => ({ label: t(`engagement.features.${feature}`), value: signed(overview.model.topup.coefficients[index + 1] ?? 0) }))" />
        </SetSection>
      </div>
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary" data-testid="engagement-refit" :disabled="busy" @click="emit('refit')">
          {{ refitting ? t('engagement.refitting') : t('engagement.refit') }}
        </button>
      </div>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { EngagementOverview } from '@/api/admin/engagement'
import FactList from '@/components/common/FactList.vue'
import { percent } from './engagement'

const props = defineProps<{ overview: EngagementOverview; busy: boolean; refitting: boolean }>()
const emit = defineEmits<{ refit: [] }>()
const { t, locale } = useI18n()
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`
const calibration = computed(() => {
  const bt = props.overview.model.backtest
  if (!bt.predictions) return t('engagement.model.noBacktest')
  return bt.skill >= 0 ? t('engagement.model.better', { value: percent(bt.skill) }) : t('engagement.model.worse', { value: percent(-bt.skill) })
})
const figures = computed(() => {
  const m = props.overview.model
  const bt = m.backtest
  return [
    { label: t('engagement.model.fitted'), value: new Date(m.fitted_at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }) },
    { label: t('engagement.model.backtestDays'), value: bt.predictions ? t('engagement.detail.days', { count: bt.cutoffs }) : '—' },
    { label: t('engagement.model.brier'), value: bt.predictions ? bt.brier.toFixed(3) : '—' },
    { label: t('engagement.model.baseBrier'), value: bt.predictions ? bt.base_brier.toFixed(3) : '—' },
  ]
})
const activityLine = computed(() => {
  const a = props.overview.model.activity
  return t('engagement.model.activity', { alpha: a.alpha.toFixed(2), beta: a.beta.toFixed(2), gamma: a.gamma.toFixed(3), delta: a.delta.toFixed(2), users: a.users })
})
const spendLine = computed(() => {
  const m = props.overview.model
  return t('engagement.model.spend', { p: m.spend.p.toFixed(2), q: m.spend.q.toFixed(2), gamma: m.spend.gamma.toFixed(2), zero: percent(m.spend.zero_share),
    days: m.windows.spend_days, half: m.windows.spend_half_life_days })
})
const hazardLine = computed(() => {
  const h = props.overview.model.topup
  return t(h.full ? 'engagement.model.hazard' : 'engagement.model.hazardBase', { rows: h.rows, events: h.events, rate: percent(h.base_rate) })
})
</script>

<style scoped>
.engagement-model { background: var(--ag-wall); }
.engagement-model > :not(summary) { margin-top: 1px; }
/* The fold's own chevron turns beside its name, so the name stays on the axis; the list's marker would push the grid. */
:root body .engagement-model > summary:not(#ag):not(#ag) { display: grid; align-items: stretch; gap: 1px; min-height: var(--ag-band); padding: 0; font-weight: 400; cursor: pointer; }
:root body .engagement-model > summary:not(#ag):not(#ag)::before { content: none; }
.engagement-model > summary > h2 { gap: var(--ag-space-03); }
.engagement-model[open] > summary > h2 > svg { transform: rotate(180deg); }
:root body .engagement-worse:not(#ag) { color: var(--ag-warn-ink) !important; }
.engagement-worse::before { content: '▲'; margin-inline-end: var(--ag-space-03); }
.engagement-method { display: grid; gap: var(--ag-space-05); margin: 0; padding: var(--ag-space-05) var(--ag-pad-room) var(--ag-pad-room); list-style: none; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* On a phone the version name takes the width it needs and stays one word; what the model is worth stands at the other wall. */
@media (max-width: 767px) {
  :root body .engagement-model > summary:not(#ag):not(#ag):not(#ag) { grid-template-columns: max-content minmax(0, 1fr); }
  .engagement-model > summary .ag-title-word { white-space: nowrap; }
}
</style>
