<template>
  <section class="card ag-engagement-panel ag-engagement-model" :aria-label="t('engagement.model.title')">
    <details>
      <summary class="ag-engagement-model-toggle">
        <span class="ag-engagement-model-heading"><Icon name="chartBar" size="sm" /><strong>{{ t('engagement.model.title') }}</strong></span>
        <span class="ag-engagement-muted">{{ t('engagement.model.details') }}</span>
      </summary>
      <p class="ag-engagement-model-summary">{{ modelSummary }}</p>
      <div class="ag-engagement-model-body">
        <ul class="ag-engagement-method">
          <li>{{ t('engagement.model.kept') }}</li>
          <li>{{ activityLine }}</li>
          <li>{{ spendLine }}</li>
          <li>{{ hazardLine }}</li>
          <li>{{ t('engagement.model.simulation', { paths: overview.paths }) }}</li>
        </ul>
        <table v-if="overview.model.topup.full" class="ag-engagement-coefficients">
          <thead><tr><th scope="col">{{ t('engagement.model.coefficient') }}</th><th scope="col">{{ t('engagement.model.coefficientValue') }}</th></tr></thead>
          <tbody>
            <tr v-for="(feature, index) in overview.model.topup.features" :key="feature">
              <td>{{ t(`engagement.features.${feature}`) }}</td><td>{{ signed(overview.model.topup.coefficients[index + 1] ?? 0) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="ag-engagement-model-actions">
        <p class="ag-engagement-muted">{{ t('engagement.model.cadence') }}</p>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="engagement-refit" :disabled="busy" @click="emit('refit')">
          {{ refitting ? t('engagement.refitting') : t('engagement.refit') }}
        </button>
      </div>
    </details>
    <div class="ag-engagement-model-meta">
      <span>{{ overview.model.version }}</span>
      <span>{{ t('engagement.model.backtest') }} · {{ calibration }}</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { EngagementOverview } from '@/api/admin/engagement'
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
const modelSummary = computed(() => {
  const m = props.overview.model
  const bt = m.backtest
  if (!bt.predictions) return `${m.version} · ${calibration.value}`
  return t('engagement.model.summary', { version: m.version, fitted: new Date(m.fitted_at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }),
    days: bt.cutoffs, brier: bt.brier.toFixed(3), base: bt.base_brier.toFixed(3), skill: calibration.value })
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
