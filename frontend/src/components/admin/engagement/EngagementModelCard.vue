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
.engagement-model { background: var(--ag-rule); }
.engagement-model > :not(summary) { margin-top: 1px; }
.engagement-model > .ag-floor { padding: 0; margin-inline: 0; margin-bottom: 0; }
/* The fold's own chevron turns beside its name, so the name stays on the axis; the list's marker would push the grid. */
:root body .engagement-model > summary:not(#ag):not(#ag) { display: grid; align-items: stretch; gap: 1px; min-height: var(--ag-band); padding: 0; font-weight: 400; cursor: pointer; }
:root body .engagement-model > summary:not(#ag):not(#ag)::before { content: none; }
.engagement-model > summary > h2 { gap: 8px; }
.engagement-model[open] > summary > h2 > svg { transform: rotate(180deg); }
:root body .engagement-worse:not(#ag) { color: var(--ag-warn-ink) !important; }
.engagement-worse::before { content: '▲'; margin-inline-end: 8px; }
.engagement-method { display: grid; gap: var(--ag-u); margin: 0; padding: calc(var(--ag-u) * 1.5); list-style: none; font-size: var(--ag-type-caption); line-height: 20px; }
@media (max-width: 767px) { .engagement-method { padding: var(--ag-u); } }
</style>
