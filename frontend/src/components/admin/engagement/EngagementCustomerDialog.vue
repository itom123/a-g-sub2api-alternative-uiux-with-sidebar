<template>
  <BaseDialog :show="userId !== null" :title="title" width="extra-wide" @close="emit('close')">
    <!-- The four figures stand in the order of the table's columns; under them four views, each a pair of rooms. -->
    <div v-if="!detail" class="ag-sections">
      <div v-if="loading" class="ag-room-state engagement-waiting" role="status"><LoadingSpinner /><span class="sr-only">{{ t('engagement.detail.loading') }}</span></div>
      <div v-else-if="error" class="ag-room-state engagement-waiting" role="alert">
        <EmptyState compact retry :title="error" @retry="load(userId)" />
      </div>
    </div>
    <div v-else class="ag-sections" data-testid="engagement-detail">
      <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" data-testid="engagement-detail-stats">
        <div>
          <dt>{{ t('engagement.columns.state') }}</dt>
          <dd><span class="badge engagement-condition" :class="conditionBadge(detail.condition)">{{ t(`engagement.conditions.${detail.condition}`) }}</span></dd>
          <dd class="ag-figure-note">{{ t('engagement.outlook', { days: days(detail.forecast.active_days_7d) }) }}</dd>
        </div>
        <div>
          <dt>{{ t('engagement.detail.expectedDaily') }}</dt>
          <dd>{{ formatCny(detail.expected_daily_spend) }}</dd>
          <dd class="ag-figure-note" :title="t('engagement.detail.change')">{{ detail.change === null ? t('engagement.detail.changeNone') : t('engagement.detail.changeValue', { value: signedPercent(detail.change.ratio - 1) }) }}</dd>
        </div>
        <div>
          <dt>{{ t('engagement.detail.balance') }}</dt>
          <dd>{{ formatCny(detail.balance) }}</dd>
          <dd class="ag-figure-note">{{ runwayText(t, detail.runway_days) }}</dd>
        </div>
        <div>
          <dt>{{ t('engagement.columns.p7') }}</dt>
          <dd data-testid="engagement-detail-p7" :title="`${t('engagement.stats.interval')} ${percent(detail.forecast.p_topup_7d_low)} – ${percent(detail.forecast.p_topup_7d_high)}`">{{ percent(detail.forecast.p_topup_7d) }}</dd>
          <dd class="ag-figure-note" :title="t('engagement.detail.next')">{{ t('engagement.detail.nextValue', { when: nextTopupText(t, detail.forecast.next_topup_days) }) }}</dd>
        </div>
      </dl>
      <ViewTabs v-model="view" :tabs="views" :label="t('engagement.overview.customers')" :id-base="idBase" />

      <div :id="`${idBase}-panel-${view}`" class="engagement-panel" role="tabpanel" :aria-labelledby="`${idBase}-tab-${view}`" tabindex="0">
        <template v-if="view === 'forecast'">
          <div class="ag-rooms" data-stack>
            <section class="ag-section">
              <TitleCard :level="4" :title="t('engagement.detail.chance')">
                <template #left><span class="engagement-reading"><span>{{ t('engagement.detail.p1') }}</span><strong>{{ percent(detail.forecast.p_topup_1d) }}</strong></span></template>
                <template #right><span class="engagement-reading"><span>{{ t('engagement.detail.p30') }}</span><strong>{{ percent(detail.forecast.p_topup_30d) }}</strong></span></template>
              </TitleCard>
              <figure class="engagement-figure">
                <div class="engagement-plot"><Line :data="topupChart" :options="percentOptions" :aria-label="t('engagement.detail.topupCurve')" role="img" /></div>
                <figcaption>{{ t('engagement.detail.topupCurve') }}</figcaption>
              </figure>
            </section>
            <section class="ag-section">
              <TitleCard :level="4" :title="t('engagement.detail.cumulative')">
                <template #left><span class="engagement-reading" :title="range(detail.forecast.spend_7d)"><span>{{ t('engagement.detail.p7') }}</span><strong>{{ roughCny(detail.forecast.spend_7d.mean) }}</strong></span></template>
                <template #right><span class="engagement-reading" :title="range(detail.forecast.spend_30d)"><span>{{ t('engagement.detail.p30') }}</span><strong>{{ roughCny(detail.forecast.spend_30d.mean) }}</strong></span></template>
              </TitleCard>
              <figure class="engagement-figure">
                <div class="engagement-plot"><Line :data="spendChart" :options="moneyOptions" :plugins="[spendTheme]" :aria-label="t('engagement.detail.spendCurve')" role="img" /></div>
                <figcaption>{{ t('engagement.detail.spendKey') }}</figcaption>
              </figure>
            </section>
          </div>
          <SetSection :level="4" bare :title="t('engagement.detail.drivers')">
            <ul v-if="detail.drivers?.length" class="ag-rooms engagement-drivers" data-stack :style="{ '--ag-rooms': Math.min(4, detail.drivers.length) }">
              <li v-for="driver in detail.drivers" :key="driver.feature"><span :data-effect="driver.effect > 0 ? 'up' : 'down'">{{ driverText(t, driver, detail.topups) }}</span></li>
            </ul>
            <p v-else class="engagement-none">{{ t('engagement.detail.noDrivers') }}</p>
          </SetSection>
        </template>

        <div v-else-if="view === 'profile'" class="ag-rooms" data-stack>
          <SetSection :level="4" bare :title="t('engagement.detail.who')">
            <FactList data-testid="engagement-profile-facts" :columns="1" :facts="profileFacts" />
          </SetSection>
          <SetSection :level="4" bare :title="t('engagement.detail.usagePattern')">
            <FactList :columns="1" :facts="usageFacts" />
          </SetSection>
        </div>

        <div v-else-if="view === 'money'" class="ag-rooms" data-stack>
          <SetSection :level="4" bare :title="t('engagement.detail.outlook')">
            <FactList :columns="1" :facts="moneyFacts" />
          </SetSection>
          <SetSection :level="4" bare :title="t('engagement.detail.history')">
            <FactList v-if="detail.topup_history?.length" :columns="1" :facts="historyFacts" />
            <p v-else class="ag-room-state">{{ t('engagement.detail.noHistory') }}</p>
          </SetSection>
        </div>

        <!-- Nine readings, nine equal rooms: the view is as high as the others, so the rooms share its height. A phone reads
             them as a list, name and figure on one line. -->
        <FactList v-else-if="phone" :columns="1" :facts="indicatorFacts" />
        <dl v-else class="ag-rooms ag-figures" data-words data-pair style="--ag-rooms: 3">
          <div v-for="fact in indicatorFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
        </dl>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, CategoryScale, Filler, LinearScale, LineElement, PointElement, Tooltip, type Plugin } from 'chart.js'
import { Line } from '@/components/charts/runtime'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import FactList, { type Fact } from '@/components/common/FactList.vue'
import { engagementAPI, type EngagementDetail, type EngagementInterval } from '@/api/admin/engagement'
import { conditionBadge, days, driverText, hoursRange, nextTopupText, percent, pinTicks, rangeCny, roughCny, runwayText } from './engagement'
import { formatCny, toCny } from '@/utils/currency'
import { formatDateOnly, formatDateTime } from '@/utils/format'
import { usePhoneWidth } from '@/composables/usePhoneWidth'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

const props = defineProps<{ userId: number | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const phone = usePhoneWidth()

type View = 'forecast' | 'profile' | 'money' | 'indicators'
const idBase = useId()
const view = ref<View>('forecast')
const views = computed(() => [
  { value: 'forecast' as const, label: t('engagement.detail.forecast') },
  { value: 'profile' as const, label: t('engagement.detail.profile') },
  { value: 'money' as const, label: t('engagement.detail.topups') },
  { value: 'indicators' as const, label: t('engagement.detail.engagement') },
])

const detail = ref<EngagementDetail | null>(null)
const title = computed(() => {
  const customer = detail.value
  if (!customer) return t('engagement.title')
  // A long address may break after its @, never inside a word.
  const email = customer.email.replace('@', '@\u200b')
  return customer.username ? `${customer.username} · ${email}` : email
})
const loading = ref(false)
const error = ref('')
let controller: AbortController | undefined

async function load(id: number | null) {
  controller?.abort()
  detail.value = null
  view.value = 'forecast'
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
  return `${t('engagement.stats.interval')} ${rangeCny(iv)}`
}

const profileFacts = computed<Fact[]>(() => {
  const d = detail.value
  if (!d) return []
  const { profile } = d
  return [
    { label: t('engagement.detail.payer'), value: t(`engagement.payers.${profile.payer}`) },
    ...(profile.subscription_until ? [{ label: t('engagement.detail.subscription'), value: formatDateOnly(profile.subscription_until), datetime: profile.subscription_until }] : []),
    { label: t('engagement.detail.segment'), value: t(`engagement.segments.${profile.segment}`) },
    { label: t('engagement.detail.value'), value: t('engagement.detail.valueShare', { value: profile.value_class, share: percent(profile.value_share) }), title: t('engagement.overview.concentrationNote') },
    { label: t('engagement.detail.paid30'), value: formatCny(profile.paid_30d) },
  ]
})
const usageFacts = computed<Fact[]>(() => {
  const d = detail.value
  return d ? [
    { label: t('engagement.detail.rhythm'), value: t(`engagement.rhythms.${d.profile.rhythm}`) },
    { label: t('engagement.detail.peakHours'), value: hoursRange(d.peak_hours) },
    { label: t('engagement.detail.client'), value: d.profile.client ? t('engagement.detail.shareOf', { name: d.profile.client.name, share: percent(d.profile.client.share) }) : '' },
    ...(d.models?.length ? d.models.slice(0, 3).map((model) => ({ label: model.model, value: percent(model.share) })) : [{ label: t('engagement.detail.models'), value: '' }]),
  ] : []
})
const moneyFacts = computed<Fact[]>(() => {
  const d = detail.value
  return d ? [
    { label: t('engagement.detail.amount'), value: formatCny(d.typical_topup) },
    { label: t('engagement.detail.amount30'), value: roughCny(d.forecast.topup_amount_30d.mean) },
    { label: t('engagement.detail.next'), value: nextTopupText(t, d.forecast.next_topup_days) },
    { label: t('engagement.detail.deplete7'), value: percent(d.forecast.p_deplete_7d) },
    { label: t('engagement.detail.depletion'), value: nextTopupText(t, d.forecast.depletion_days) },
  ] : []
})
const historyFacts = computed<Fact[]>(() => (detail.value?.topup_history ?? []).slice(0, 10).map((move) => ({
  label: `${formatDateTime(move.at).split(/[ ,]/)[0]} · ${t(`engagement.detail.sources.${move.source}`)}`,
  value: formatCny(move.amount),
  title: formatDateTime(move.at),
})))
const indicatorFacts = computed<Fact[]>(() => {
  const d = detail.value
  return d ? [
    { label: t('engagement.detail.active7'), value: percent(d.forecast.p_active_7d) },
    { label: t('engagement.detail.active30'), value: percent(d.forecast.p_active_30d) },
    { label: t('engagement.detail.activeDays30'), value: t('engagement.detail.days', { count: Math.round(d.forecast.active_days_30d) }) },
    { label: t('engagement.detail.meanActiveDay'), value: formatCny(d.mean_active_day) },
    { label: t('engagement.detail.balanceShare'), value: percent(d.balance_share) },
    { label: t('engagement.detail.pastDays30'), value: t('engagement.detail.days', { count: d.active_days_30d }) },
    { label: t('engagement.detail.level'), value: t('engagement.detail.levelValue', { level: d.level, progress: percent(d.level_progress) }) },
    { label: t('engagement.detail.lifetimePoints'), value: whole(d.lifetime_points) },
    { label: t('engagement.detail.commitment'), value: t('engagement.detail.commitmentValue', { value: d.engagement.commitment }) },
  ] : []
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
  datasets: [{ label: t('engagement.detail.chance'), data: (detail.value?.forecast.topup_cdf ?? []).map((p) => Math.round(p * 1000) / 10), fill: false, tension: 0.2 }],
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

type Reading = { dataset: { label?: string }; parsed: { y: number | null } }
const reads = (say: (value: number) => string) => ({ legend: { display: false }, tooltip: { callbacks: { label: (item: Reading) => `${item.dataset.label}: ${say(item.parsed.y ?? 0)}` } } })

const percentOptions = {
  ...baseOptions,
  plugins: reads((value) => `${value}%`),
  scales: { y: { min: 0, max: 100, ticks: { callback: (value: string | number) => `${value}%` } }, x: pinTicks([0, 10, 19, 29]) },
}

// The first day, today and the last day, and the middle between each two.
const moneyOptions = computed(() => {
  const today = Math.max(0, Math.min(30, detail.value?.history.length ?? 0) - 1)
  const ahead = detail.value?.forecast.spend_path?.length ?? 0
  const points = [0, Math.round(today / 2), today, today + Math.round(ahead / 2), today + ahead]
  return {
    ...baseOptions,
    plugins: reads((value) => `¥${value.toFixed(2)}`),
    scales: { y: { beginAtZero: true, ticks: { callback: (value: string | number) => `¥${Number(value).toLocaleString()}` } }, x: pinTicks([...new Set(points)]) },
  }
})
</script>

<style scoped>
/* The state wears the mark it has in the list, at the size of the figures beside it. */
:root body .engagement-condition:not(#ag):not(#ag) { font-size: inherit; font-weight: inherit; line-height: inherit; }
/* On its way, or not to be read, a customer keeps the height of the first view: the dialog does not jump. */
@media (min-width: 768px) { .engagement-waiting { min-height: min(var(--ag-space-13) * 4, 100dvh - 169px); } }
/* A chart's two readings flank its name on the lines the plot below keeps, and on the same two lines in both rooms. */
.engagement-reading { display: grid; margin: 0 auto 0 var(--ag-pad-room); font-variant-numeric: tabular-nums; }
.ag-title-side:last-child > .engagement-reading { margin: 0 var(--ag-pad-room) 0 auto; text-align: end; }
:root body .engagement-reading > span:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.engagement-reading > strong { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.engagement-figure { display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: var(--ag-space-03); margin: 0; padding: var(--ag-space-03) var(--ag-pad-room) var(--ag-space-05); }
.engagement-plot { position: relative; min-width: 0; height: 240px; }
:root body .engagement-figure > figcaption:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* Every view fills the same height, so choosing one moves nothing but its own content. */
.engagement-panel { display: grid; grid-template-rows: minmax(0, 1fr); grid-auto-rows: auto; gap: 1px; background: var(--ag-wall); }
.engagement-panel > .ag-facts { background: var(--ag-paper); }
.engagement-panel > .ag-figures { grid-auto-rows: minmax(0, 1fr); }
@media (min-width: 768px) { .engagement-panel { min-height: 464px; } }
.engagement-drivers { margin: 0; padding: 0; list-style: none; }
.engagement-drivers > li { display: flex; align-items: center; justify-content: center; min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-space-05); text-align: center; text-wrap: balance; }
.engagement-drivers [data-effect='up']::before { content: '↑ '; }
.engagement-drivers [data-effect='down']::before { content: '↓ '; }
:root body .engagement-none:not(#ag) { margin: 0; padding: var(--ag-space-05) var(--ag-space-06); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
</style>
