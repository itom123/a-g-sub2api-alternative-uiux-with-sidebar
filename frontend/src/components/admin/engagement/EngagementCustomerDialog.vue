<template>
  <BaseDialog :show="userId !== null" :title="detail?.email || t('engagement.title')" width="extra-wide" @close="emit('close')">
    <p v-if="loading && !detail" class="ag-engagement-muted" role="status">{{ t('engagement.detail.loading') }}</p>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <!-- Two columns that fill independently: what will happen (forecast, balance) beside who the customer is
         (habits, the town's engagement mathematics). -->
    <div v-if="detail" class="ag-engagement-detail" data-testid="engagement-detail">
      <div class="ag-engagement-column">
        <section class="ag-engagement-section">
          <h4>{{ t('engagement.detail.forecast') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.p1') }}</dt><dd>{{ percent(detail.forecast.p_topup_1d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.p7') }}</dt><dd data-testid="engagement-detail-p7">{{ percent(detail.forecast.p_topup_7d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.p30') }}</dt><dd>{{ percent(detail.forecast.p_topup_30d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.next') }}</dt><dd>{{ nextTopupText(t, detail.forecast.next_topup_days) }}</dd></div>
            <div><dt>{{ t('engagement.detail.amount') }}</dt><dd>{{ formatCny(detail.typical_topup) }}</dd></div>
            <div><dt>{{ t('engagement.detail.hazardToday') }}</dt><dd>{{ percent(detail.topup_hazard_today) }}</dd></div>
          </dl>
          <figure class="ag-engagement-figure">
            <figcaption>{{ t('engagement.detail.topupCurve') }}</figcaption>
            <div class="ag-engagement-plot"><Line :data="topupChart" :options="percentOptions" /></div>
          </figure>
          <h5>{{ t('engagement.detail.drivers') }}</h5>
          <ul class="ag-engagement-drivers" data-layout="list">
            <li v-for="driver in detail.drivers ?? []" :key="driver.feature" :data-effect="driver.effect > 0 ? 'up' : 'down'">{{ driverText(t, driver) }}</li>
          </ul>
        </section>

        <section class="ag-engagement-section">
          <h4>{{ t('engagement.detail.balance') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.balance') }}</dt><dd>{{ formatCny(detail.balance) }}</dd></div>
            <div><dt>{{ t('engagement.detail.runway') }}</dt><dd>{{ runwayText(t, detail.runway_days) }}</dd></div>
            <div><dt>{{ t('engagement.detail.deplete7') }}</dt><dd>{{ percent(detail.forecast.p_deplete_7d) }}</dd></div>
            <div><dt>{{ t('engagement.detail.depletion') }}</dt><dd>{{ nextTopupText(t, detail.forecast.depletion_days) }}</dd></div>
          </dl>
          <h5>{{ t('engagement.detail.history') }}</h5>
          <ul v-if="detail.topup_history?.length" class="ag-engagement-models">
            <li v-for="move in detail.topup_history.slice(0, 10)" :key="move.at + move.amount">
              <span>{{ formatDateTime(move.at) }} · {{ move.source === 'admin' ? t('engagement.detail.sourceAdmin') : t('engagement.detail.sourcePayment') }}</span>
              <span class="tabular-nums">{{ formatCny(move.amount) }}</span>
            </li>
          </ul>
          <p v-else class="ag-engagement-muted">{{ t('engagement.detail.noHistory') }}</p>
        </section>
      </div>
      <div class="ag-engagement-column">
        <section class="ag-engagement-section">
          <h4>{{ t('engagement.detail.spending') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.detail.pAlive') }}</dt><dd>{{ percent(detail.p_alive) }}</dd></div>
            <div><dt>{{ t('engagement.detail.activeDay') }}</dt><dd>{{ percent(detail.active_day_chance) }}</dd></div>
            <div><dt>{{ t('engagement.detail.expectedDaily') }}</dt><dd>{{ formatCny(detail.expected_daily_spend) }}</dd></div>
            <div><dt>{{ t('engagement.detail.meanPaidDay') }}</dt><dd>{{ formatCny(detail.mean_paid_day) }}</dd></div>
            <div><dt>{{ t('engagement.detail.spend7') }}</dt><dd>{{ formatCny(detail.forecast.spend_7d.mean) }}<small>{{ range(detail.forecast.spend_7d) }}</small></dd></div>
            <div><dt>{{ t('engagement.detail.spend30') }}</dt><dd>{{ formatCny(detail.forecast.spend_30d.mean) }}<small>{{ range(detail.forecast.spend_30d) }}</small></dd></div>
            <div><dt>{{ t('engagement.detail.balanceShare') }}</dt><dd>{{ percent(detail.balance_share) }}</dd></div>
            <div><dt>{{ t('engagement.detail.trend') }}</dt><dd>{{ detail.trend === null ? t('engagement.detail.trendNone') : signedPercent(detail.trend) }}</dd></div>
            <div><dt>{{ t('engagement.detail.peakHours') }}</dt><dd>{{ hoursRange(detail.peak_hours) }}</dd></div>
            <div><dt>{{ t('engagement.detail.weekdays') }}</dt><dd>{{ busiestDays }}</dd></div>
          </dl>
          <figure class="ag-engagement-figure">
            <figcaption>{{ t('engagement.detail.spendCurve') }}</figcaption>
            <div class="ag-engagement-plot"><Line :data="spendChart" :options="moneyOptions" /></div>
            <p class="ag-engagement-muted">{{ t('engagement.detail.spendKey') }}</p>
          </figure>
          <template v-if="detail.models?.length">
            <h5>{{ t('engagement.detail.models') }}</h5>
            <ul class="ag-engagement-models">
              <li v-for="model in detail.models" :key="model.model"><span>{{ model.model }}</span><span class="tabular-nums">{{ percent(model.share) }}</span></li>
            </ul>
          </template>
        </section>

        <section class="ag-engagement-section">
          <h4>{{ t('engagement.detail.engagement') }}</h4>
          <dl class="ag-engagement-facts">
            <div><dt>{{ t('engagement.columns.state') }}</dt><dd>{{ t(`engagement.conditions.${detail.condition}`) }} · {{ t('engagement.level', { level: detail.level }) }}</dd></div>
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
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, Filler, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'
import { Line } from 'vue-chartjs'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { engagementAPI, type EngagementDetail, type EngagementInterval } from '@/api/admin/engagement'
import { driverText, hoursRange, nextTopupText, percent, runwayText } from './engagement'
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

watch(() => props.userId, async (id) => {
  controller?.abort()
  detail.value = null
  error.value = ''
  if (id === null) return
  controller = new AbortController()
  loading.value = true
  try {
    detail.value = await engagementAPI.getCustomer(id, controller.signal)
  } catch {
    if (!controller.signal.aborted) error.value = t('engagement.loadFailed')
  } finally {
    loading.value = false
  }
}, { immediate: true })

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

const days30 = Array.from({ length: 30 }, (_, k) => String(k + 1))

const topupChart = computed(() => ({
  labels: days30,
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
  const base = total
  const path = d.forecast.spend_path ?? []
  const pad = (values: number[]) => [...Array(past.length - 1).fill(null), base, ...values.map((v) => Math.round((base + (toCny(v) || 0)) * 100) / 100)]
  const labels = [...past.map((_, i) => String(i - past.length + 1)), ...path.map((_, i) => `+${i + 1}`)]
  const style = { agStyled: true, pointRadius: 0, tension: 0.2 }
  return {
    labels,
    datasets: [
      { ...style, label: 'actual', data: [...actual, ...Array(path.length).fill(null)], borderColor: ink, borderWidth: 2, fill: false },
      { ...style, label: 'p10', data: pad(path.map((iv) => iv.p10)), borderColor: 'transparent', borderWidth: 0, fill: false },
      { ...style, label: 'p90', data: pad(path.map((iv) => iv.p90)), borderColor: 'transparent', borderWidth: 0, backgroundColor: wash, fill: '-1' },
      { ...style, label: 'p50', data: pad(path.map((iv) => iv.p50)), borderColor: ink, borderWidth: 2, borderDash: [6, 4], fill: false },
    ],
  }
})

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false },
}

const percentOptions = {
  ...baseOptions,
  scales: { y: { min: 0, max: 100, ticks: { callback: (value: string | number) => `${value}%` } }, x: { ticks: { maxTicksLimit: 8 } } },
}

const moneyOptions = {
  ...baseOptions,
  scales: { y: { beginAtZero: true, ticks: { callback: (value: string | number) => `¥${Number(value).toLocaleString()}` } }, x: { ticks: { maxTicksLimit: 8 } } },
}
</script>
