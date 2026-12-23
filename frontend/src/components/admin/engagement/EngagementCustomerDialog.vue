<template>
  <BaseDialog :show="userId !== null" :title="detail?.email || t('engagement.title')" width="extra-wide" @close="emit('close')">
    <p v-if="loading" class="ag-engagement-muted" role="status">{{ t('engagement.detail.loading') }}</p>
    <div v-else-if="error" class="ag-engagement-error" role="alert">
      <span>{{ error }}</span><button class="btn btn-secondary btn-sm" type="button" @click="load(userId)">{{ t('engagement.retry') }}</button>
    </div>
    <div v-if="detail" class="ag-engagement-detail" data-testid="engagement-detail">
      <header class="ag-engagement-profile">
        <span class="ag-engagement-state"><SignalIcon :aspect="conditionSignal(detail.condition)" :label="t(`engagement.conditions.${detail.condition}`)" aria-hidden="true" />{{ t(`engagement.conditions.${detail.condition}`) }}</span>
        <span v-if="detail.username">{{ detail.username }}</span>
        <span class="ag-engagement-muted">{{ t('engagement.level', { level: detail.level }) }}</span>
      </header>
      <dl class="ag-engagement-detail-stats">
        <div><dt>{{ t('engagement.columns.p7') }}</dt><dd data-testid="engagement-detail-p7">{{ percent(detail.forecast.p_topup_7d) }}</dd></div>
        <div><dt>{{ t('engagement.detail.next') }}</dt><dd>{{ nextTopupText(t, detail.forecast.next_topup_days) }}</dd></div>
        <div><dt>{{ t('engagement.detail.balance') }}</dt><dd>{{ formatCny(detail.balance) }}<small>{{ runwayText(t, detail.runway_days) }}</small></dd></div>
        <div><dt>{{ t('engagement.detail.expectedDaily') }}</dt><dd>{{ formatCny(detail.expected_daily_spend) }}</dd></div>
      </dl>
      <div class="ag-engagement-detail-grid">
        <section class="card ag-engagement-section">
          <h4 class="ag-chart-title">{{ t('engagement.detail.forecast') }}</h4>
          <dl class="ag-engagement-horizons">
            <div><dt>{{ t('engagement.detail.p1') }}</dt><dd>{{ percent(detail.forecast.p_topup_1d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.p7') }}</dt><dd>{{ percent(detail.forecast.p_topup_7d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.p30') }}</dt><dd>{{ percent(detail.forecast.p_topup_30d) }}</dd></div>
          </dl>
          <figure class="ag-engagement-figure">
            <figcaption>{{ t('engagement.detail.topupCurve') }}</figcaption>
            <div class="ag-engagement-plot"><Line :data="topupChart" :options="percentOptions" :aria-label="t('engagement.detail.topupCurve')" role="img" /></div>
          </figure>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.amount') }}</dt><dd>{{ formatCny(detail.typical_topup) }}</dd></div>
            <div><dt>{{ t('engagement.detail.hazardToday') }}</dt><dd>{{ percent(detail.topup_hazard_today) }}</dd></div>
          </dl>
          <h5>{{ t('engagement.detail.drivers') }}</h5>
          <ul v-if="detail.drivers?.length" class="ag-engagement-drivers" data-layout="list">
            <li v-for="driver in detail.drivers" :key="driver.feature" :data-effect="driver.effect > 0 ? 'up' : 'down'">{{ driverText(t, driver) }}</li>
          </ul>
          <p v-else class="ag-engagement-muted">{{ t('engagement.detail.noDrivers') }}</p>
        </section>
        <section class="card ag-engagement-section">
          <h4 class="ag-chart-title">{{ t('engagement.detail.spending') }}</h4>
          <dl class="ag-engagement-horizons ag-engagement-spend-estimates">
            <div><dt>{{ t('engagement.detail.spend7') }}</dt><dd>{{ formatCny(detail.forecast.spend_7d.mean) }}<small>{{ range(detail.forecast.spend_7d) }}</small></dd></div>
            <div><dt>{{ t('engagement.detail.spend30') }}</dt><dd>{{ formatCny(detail.forecast.spend_30d.mean) }}<small>{{ range(detail.forecast.spend_30d) }}</small></dd></div>
          </dl>
          <figure class="ag-engagement-figure">
            <figcaption>{{ t('engagement.detail.spendCurve') }}</figcaption>
            <div class="ag-engagement-plot"><Line :data="spendChart" :options="moneyOptions" :plugins="[spendTheme]" :aria-label="t('engagement.detail.spendCurve')" role="img" /></div>
            <p class="ag-engagement-muted">{{ t('engagement.detail.spendKey') }}</p>
          </figure>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.pAlive') }}</dt><dd>{{ percent(detail.p_alive) }}</dd></div>
            <div><dt>{{ t('engagement.detail.activeDay') }}</dt><dd>{{ percent(detail.active_day_chance) }}</dd></div>
            <div><dt>{{ t('engagement.detail.meanPaidDay') }}</dt><dd>{{ formatCny(detail.mean_paid_day) }}</dd></div>
            <div><dt>{{ t('engagement.detail.balanceShare') }}</dt><dd>{{ percent(detail.balance_share) }}</dd></div>
            <div><dt>{{ t('engagement.detail.trend') }}</dt><dd>{{ detail.trend === null ? t('engagement.detail.trendNone') : signedPercent(detail.trend) }}</dd></div>
          </dl>
        </section>
        <section class="card ag-engagement-section">
          <h4 class="ag-chart-title">{{ t('engagement.detail.balanceAndHistory') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.runway') }}</dt><dd>{{ runwayText(t, detail.runway_days) }}</dd></div>
            <div><dt>{{ t('engagement.detail.deplete7') }}</dt><dd>{{ percent(detail.forecast.p_deplete_7d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.depletion') }}</dt><dd>{{ nextTopupText(t, detail.forecast.depletion_days) }}</dd></div>
          </dl>
          <h5>{{ t('engagement.detail.history') }}</h5>
          <ul v-if="detail.topup_history?.length" class="ag-engagement-models">
            <li v-for="move in detail.topup_history.slice(0, 10)" :key="move.at + move.amount">
              <span>{{ formatDateTime(move.at) }}<small>{{ move.source === 'admin' ? t('engagement.detail.sourceAdmin') : t('engagement.detail.sourcePayment') }}</small></span>
              <strong>{{ formatCny(move.amount) }}</strong>
            </li>
          </ul>
          <p v-else class="ag-engagement-muted">{{ t('engagement.detail.noHistory') }}</p>
        </section>
        <section class="card ag-engagement-section">
          <h4 class="ag-chart-title">{{ t('engagement.detail.usagePattern') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.peakHours') }}</dt><dd>{{ hoursRange(detail.peak_hours) }}</dd></div>
            <div><dt>{{ t('engagement.detail.weekdays') }}</dt><dd>{{ busiestDays }}</dd></div>
          </dl>
          <h5>{{ t('engagement.detail.models') }}</h5>
          <ul v-if="detail.models?.length" class="ag-engagement-models">
            <li v-for="model in detail.models" :key="model.model"><span>{{ model.model }}</span><strong>{{ percent(model.share) }}</strong></li>
          </ul>
          <p v-else class="ag-engagement-muted">{{ t('engagement.detail.noUsage') }}</p>
        </section>
      </div>
      <section class="card ag-engagement-section">
        <h4 class="ag-chart-title">{{ t('engagement.detail.engagement') }}</h4>
        <dl class="ag-engagement-facts">
          <div><dt>{{ t('engagement.detail.levelProgress') }}</dt><dd>{{ percent(detail.level_progress) }}</dd></div>
          <div><dt>{{ t('engagement.detail.lifetimePoints') }}</dt><dd>{{ whole(detail.lifetime_points) }}</dd></div>
          <div><dt>{{ t('engagement.detail.points30') }}</dt><dd>{{ whole(detail.points_30d) }}</dd></div>
          <div><dt>{{ t('engagement.detail.commitment') }}</dt><dd>{{ t('engagement.detail.commitmentValue', { value: detail.engagement.commitment }) }}</dd></div>
          <div><dt>{{ t('engagement.detail.weeks') }}</dt><dd>{{ detail.engagement.qualifying_weeks }} / {{ detail.engagement.lifetime_weeks }}</dd></div>
          <div><dt>{{ t('engagement.detail.tenure') }}</dt><dd>{{ t('engagement.detail.days', { count: detail.engagement.tenure_days }) }}</dd></div>
          <div><dt>{{ t('engagement.detail.vitality') }}</dt><dd>{{ percent(detail.vitality) }}</dd></div>
          <div><dt>{{ t('engagement.detail.reserve') }}</dt><dd>{{ reserveDays }}</dd></div>
          <div><dt>{{ t('engagement.detail.sustainable') }}</dt><dd>{{ percent(detail.sustainable_share) }}</dd></div>
        </dl>
      </section>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, Filler, LinearScale, LineElement, PointElement, Tooltip, type Plugin } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import SignalIcon from '@/components/common/SignalIcon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { engagementAPI, type EngagementDetail, type EngagementInterval } from '@/api/admin/engagement'
import { conditionSignal, driverText, hoursRange, nextTopupText, percent, runwayText } from './engagement'
import { formatCny, toCny } from '@/utils/currency'
import { formatDateTime } from '@/utils/format'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

const props = defineProps<{ userId: number | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const detail = ref<EngagementDetail | null>(null)
const loading = ref(false)
const error = ref('')
let controller: AbortController | undefined

async function load(id: number | null) {
  controller?.abort()
  detail.value = null
  error.value = ''
  loading.value = false
  if (id === null) return
  const request = new AbortController()
  controller = request
  loading.value = true
  try {
    const data = await engagementAPI.getCustomer(id, request.signal)
    if (!request.signal.aborted) detail.value = data
  } catch {
    if (!request.signal.aborted) error.value = t('engagement.loadFailed')
  } finally {
    if (controller === request) loading.value = false
  }
}
watch(() => props.userId, load, { immediate: true })
onBeforeUnmount(() => controller?.abort())

function whole(value: number): string {
  return Math.round(value).toLocaleString()
}

function signedPercent(value: number): string {
  return `${value >= 0 ? '+' : '−'}${percent(Math.abs(value))}`
}

function range(iv: EngagementInterval): string {
  return ` ${t('engagement.detail.interval', { low: formatCny(iv.p10), high: formatCny(iv.p90) })}`
}

const busiestDays = computed(() => {
  const shares = detail.value?.weekdays
  if (!shares?.length) return '—'
  const names = t('engagement.weekdayNames').split(',')
  return shares.map((share, index) => ({ share, index })).sort((a, b) => b.share - a.share).slice(0, 2)
    .map(({ share, index }) => `${names[index] ?? index} ${percent(share)}`).join(' · ')
})

const reserveDays = computed(() => {
  const m = detail.value?.momentum
  if (!m || m.upkeep <= 0) return '—'
  return t('engagement.detail.reserveDays', { days: Math.round(m.reserve / m.upkeep) })
})

/** The page's ink and a pale wash of it, read from the theme, for the datasets that draw their own strokes. */
function inks(): { ink: string; wash: string } {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--ag-ink').trim() || '#000000'
  const hex = value.startsWith('#') && (value.length === 7 || value.length === 4) ? value : '#000000'
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16))
  return { ink: full, wash: `rgba(${r}, ${g}, ${b}, 0.12)` }
}

const days30 = computed(() => Array.from({ length: 30 }, (_, k) => t('engagement.overview.day', { day: k + 1 })))

const topupChart = computed(() => ({
  labels: days30.value,
  datasets: [{ label: t('engagement.detail.topupCurve'), data: (detail.value?.forecast.topup_cdf ?? []).map((p) => Math.round(p * 1000) / 10), fill: false, tension: 0.2 }],
}))

const spendChart = computed(() => {
  const d = detail.value
  const { ink, wash } = inks()
  if (!d) return { labels: [], datasets: [] }
  const past = d.history.slice(-30)
  const actual: Array<number | null> = []
  let total = 0
  for (const day of past) {
    total += toCny(day.spend) || 0
    actual.push(Math.round(total * 100) / 100)
  }
  if (!actual.length) actual.push(0)
  const base = total
  const path = d.forecast.spend_path ?? []
  const pad = (values: number[]) => [...Array(actual.length - 1).fill(null), base, ...values.map((v) => Math.round((base + (toCny(v) || 0)) * 100) / 100)]
  const labels = [...(past.length ? past.map((day) => day.day.slice(5, 10)) : [t('engagement.detail.current')]), ...path.map((_, i) => t('engagement.overview.day', { day: i + 1 }))]
  const style = { agStyled: true, pointRadius: 0, tension: 0.2 }
  return {
    labels,
    datasets: [
      { ...style, label: t('engagement.detail.actual'), data: [...actual, ...Array(path.length).fill(null)], borderColor: ink, borderWidth: 2, fill: false },
      { ...style, label: t('engagement.detail.lower'), data: pad(path.map((iv) => iv.p10)), borderColor: 'transparent', borderWidth: 0, fill: false },
      { ...style, label: t('engagement.detail.upper'), data: pad(path.map((iv) => iv.p90)), borderColor: 'transparent', borderWidth: 0, backgroundColor: wash, fill: '-1' },
      { ...style, label: t('engagement.detail.predicted'), data: pad(path.map((iv) => iv.p50)), borderColor: ink, borderWidth: 2, borderDash: [6, 4], fill: false },
    ],
  }
})

// Re-read ink on every theme-triggered chart update, including a theme switch while this dialog is open.
const spendTheme: Plugin<'line'> = {
  id: 'engagement-spend-ink',
  beforeUpdate(chart) {
    const { ink, wash } = inks()
    chart.data.datasets.forEach((dataset, index) => {
      dataset.borderColor = index === 0 || index === 3 ? ink : 'transparent'
      if (index === 2) dataset.backgroundColor = wash
    })
  },
}

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false },
  plugins: { legend: { display: false } },
  elements: { point: { radius: 0, hitRadius: 12 } },
}

const percentOptions = {
  ...baseOptions,
  scales: { y: { min: 0, max: 100, ticks: { callback: (value: string | number) => `${value}%` } }, x: { ticks: { maxTicksLimit: 5, maxRotation: 0 } } },
}

const moneyOptions = {
  ...baseOptions,
  scales: { y: { beginAtZero: true, ticks: { callback: (value: string | number) => `¥${Number(value).toLocaleString()}` } }, x: { ticks: { maxTicksLimit: 5, maxRotation: 0 } } },
}
</script>
