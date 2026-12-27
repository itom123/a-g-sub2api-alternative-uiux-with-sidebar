<template>
  <!-- How far the figures can be trusted: the model and its backtest stand on the folded title, everything else inside. -->
  <section :aria-label="t('engagement.model.title')">
    <details class="engagement-model">
      <summary class="ag-title-card">
        <span class="ag-title-side"><span class="ag-title-word">{{ overview.model.version }}</span></span>
        <h2 data-plain>{{ t('engagement.model.title') }}<Icon name="chevronDown" size="sm" aria-hidden="true" /></h2>
        <span class="ag-title-side"><span class="ag-title-word" :class="{ 'engagement-worse': overview.model.backtest.topup.predictions && overview.model.backtest.topup.skill < 0 }">{{ calibration }}</span></span>
      </summary>
      <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" data-testid="engagement-model-fit">
        <div v-for="figure in figures" :key="figure.label"><dt>{{ figure.label }}</dt><dd>{{ figure.value }}</dd><dd class="ag-figure-note">{{ figure.note }}</dd></div>
      </dl>
      <div class="ag-rooms" data-stack :style="{ '--ag-rooms': coefficients.length ? 2 : 1 }">
        <SetSection bare :title="t('engagement.model.details')">
          <ul class="engagement-method">
            <li v-for="line in method" :key="line">{{ line }}</li>
          </ul>
        </SetSection>
        <SetSection v-if="coefficients.length" bare :title="t('engagement.model.coefficientValue')">
          <FactList data-testid="engagement-coefficients" :columns="1" :facts="coefficients" />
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
import type { EngagementOverview, EngagementRegression, EngagementScore } from '@/api/admin/engagement'
import FactList, { type Fact } from '@/components/common/FactList.vue'
import { percent } from './engagement'

const props = defineProps<{ overview: EngagementOverview; busy: boolean; refitting: boolean }>()
const emit = defineEmits<{ refit: [] }>()
const { t, locale } = useI18n()
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`
const calibration = computed(() => {
  const score = props.overview.model.backtest.topup
  if (!score.predictions) return t('engagement.model.noBacktest')
  return score.skill >= 0 ? t('engagement.model.better', { value: percent(score.skill) }) : t('engagement.model.worse', { value: percent(-score.skill) })
})
const signedShare = (value: number) => (value < 0 ? `−${percent(-value)}` : percent(value))
/** The error against the plain base rate, with how sure that is. */
function skill(label: string, score: EngagementScore) {
  if (!score.predictions) return { label, value: '—', note: t('engagement.model.noBacktest') }
  return {
    label,
    value: score.skill >= 0 ? t('engagement.model.less', { value: percent(score.skill) }) : t('engagement.model.more', { value: percent(-score.skill) }),
    note: t('engagement.model.skillRange', { low: signedShare(score.skill_low), high: signedShare(score.skill_high) }),
  }
}
const figures = computed(() => {
  const m = props.overview.model
  return [
    skill(t('engagement.model.activitySkill'), m.backtest.activity),
    skill(t('engagement.model.topupSkill'), m.backtest.topup),
    { label: t('engagement.model.coverage'), value: percent(m.backtest.spend.checked), note: t('engagement.model.coverageNote', { count: m.backtest.spend.windows.toLocaleString() }) },
    { label: t('engagement.model.backtestDays'), value: t('engagement.detail.days', { count: m.backtest.cutoffs }),
      note: t('engagement.model.fitted', { time: new Date(m.fitted_at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }) }) },
  ]
})
const method = computed(() => {
  const { activity, topup } = props.overview.model
  return [
    t('engagement.model.activity', { rows: activity.rows, users: activity.users }),
    t('engagement.model.state'),
    topup.full ? t('engagement.model.topup', { rows: topup.rows, events: topup.events }) : t('engagement.model.topupBase', { rate: percent(topup.base_rate), events: topup.events }),
    t('engagement.model.spend'),
    t('engagement.model.simulation', { paths: props.overview.paths.toLocaleString() }),
    t('engagement.model.limits'),
  ]
})
function facts<Feature extends string>(regression: EngagementRegression<Feature>): Fact[] {
  if (!regression.full) return []
  return regression.features.map((feature, index) => ({ label: t(`engagement.features.${feature}`),
    value: `${signed(regression.coefficients[index + 1] ?? 0)} ± ${(regression.standard_errors[index + 1] ?? 0).toFixed(2)}` }))
}
const coefficients = computed(() => [...facts(props.overview.model.activity), ...facts(props.overview.model.topup)])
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
