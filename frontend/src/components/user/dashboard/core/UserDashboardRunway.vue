<template>
  <!-- How long the balance lasts, measured against the user's own habits (owner, 6 December 2026: a fixed 7-to-90-day
       bar warned people who top up for a day all the time). The bar is their own cycle: full is how long their usual
       full wallet lasts at their pace (runwayModel.ts). The pulse breathes with how fast the wallet is being spent right
       now, and stops when nothing is being called. The pace it assumes, and the switch that changes it, wait in the
       disclosure: they explain the answer, they are not the answer. -->
  <section class="account-runway" data-testid="balance-runway" :aria-label="t('accountInsights.runway.title')" :data-basis="basis" :data-tone="model.tone">
    <div v-if="model.fill !== null && model.cycleHours !== null" data-span="half">
      <OpsMeter
        :value="model.fill * 100"
        :tone="model.tone"
        :ticks="TICKS"
        :scale="open ? scale : []"
        :label="t('accountInsights.runway.title')"
        :value-text="headline"
        data-testid="runway-meter"
      />
    </div>
    <!-- The words stand on the axis by themselves, on one line or on two; the pulse hangs beside them. -->
    <p class="account-runway-figure" data-testid="runway-days">
      <strong><SpendPulse data-testid="runway-pulse" :speed="model.pulse" :seconds="model.pulseSeconds" :tone="model.tone" :label="pulseLabel" /><GlitchValue :value="headline" /></strong>
      <span v-if="untilText">{{ untilText }}</span>
    </p>
    <details class="account-runway-how" data-span="half" data-testid="runway-how" @toggle="open = ($event.target as HTMLDetailsElement).open">
      <summary>{{ t('accountInsights.runway.how') }}</summary>
      <div class="ag-segmented ag-segmented-sm account-runway-basis" role="group" :aria-label="t('accountInsights.runway.basis')">
        <button
          v-for="choice in BASES"
          :key="choice"
          type="button"
          :aria-pressed="basis === choice"
          :data-basis="choice"
          @click="setBasis(choice)"
        >{{ t(`accountInsights.runway.bases.${choice}`) }}</button>
      </div>
      <!-- One statement a line: a line never breaks inside "你平时的满额约 ¥840". -->
      <p class="account-runway-note" data-testid="runway-note"><span v-for="part in note" :key="part">{{ part }}</span></p>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import SpendPulse from './SpendPulse.vue'
import { formatUsageMoney } from '@/utils/usageDisplay'
import { RUNWAY_CRIT, RUNWAY_WARN, rememberPeak, runwayModel, spanParts, type DaySpend, type RunwayBasis, type TopUp } from './runwayModel'

const props = withDefaults(defineProps<{
  /** Ledger USD, like every amount on the page; the ratio is the same in any currency. */
  balanceUsd?: number | null
  todayUsd?: number | null
  rangeUsd?: number | null
  rangeDays?: number | null
  rolling30Usd?: number | null
  userId?: number | null
  topUps?: TopUp[]
  daily?: DaySpend[]
  requests30d?: number | null
  activeDays30d?: number | null
  requests60m?: number | null
  lastCallAt?: string | null
}>(), {
  balanceUsd: null, todayUsd: null, rangeUsd: null, rangeDays: null, rolling30Usd: null, userId: null,
  topUps: () => [], daily: () => [], requests30d: null, activeDays30d: null, requests60m: null, lastCallAt: null,
})

const { t } = useI18n()
const open = ref(false)
const BASES: RunwayBasis[] = ['auto', 'range', 'rolling30', 'today']
// A new key: everyone starts on their habit, whatever they picked before the runway learnt habits.
const STORAGE_KEY = 'account-insights:runway-basis-v2'
const TICKS = [RUNWAY_CRIT * 100, RUNWAY_WARN * 100]

function savedBasis(): RunwayBasis {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return BASES.includes(value as RunwayBasis) ? (value as RunwayBasis) : 'auto'
  } catch {
    return 'auto'
  }
}
const basis = ref<RunwayBasis>(savedBasis())
function setBasis(value: RunwayBasis) {
  basis.value = value
  try { localStorage.setItem(STORAGE_KEY, value) } catch { /* private mode: the choice lasts for this visit */ }
}

// The clock moves the estimate and lets the pulse stop once the last call is ten minutes old.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => { clock = setInterval(() => { now.value = new Date() }, 30_000) })
onBeforeUnmount(() => { if (clock) clearInterval(clock) })

const seenPeak = computed(() => rememberPeak(props.userId, props.balanceUsd))
const model = computed(() => runwayModel({
  balanceUsd: props.balanceUsd, now: now.value, basis: basis.value, topUps: props.topUps, daily: props.daily,
  todayUsd: props.todayUsd, rangeUsd: props.rangeUsd, rangeDays: props.rangeDays, rolling30Usd: props.rolling30Usd,
  seenPeakUsd: seenPeak.value, requests60m: props.requests60m, lastCallAt: props.lastCallAt,
  requests30d: props.requests30d, activeDays30d: props.activeDays30d,
}))

const span = (hours: number, form: 'span' | 'short' = 'span') => {
  const parts = spanParts(hours)
  return t(`accountInsights.runway.${form}.${parts.unit}`, { count: parts.value })
}
const scale = computed(() => {
  const cycle = model.value.cycleHours ?? 0
  return [
    { at: 0, label: '0' },
    { at: TICKS[0]!, label: span(cycle * RUNWAY_CRIT, 'short') },
    { at: TICKS[1]!, label: span(cycle * RUNWAY_WARN, 'short') },
    { at: 100, label: t('accountInsights.runway.fullAt', { span: span(cycle, 'short') }) },
  ]
})
const headline = computed(() => {
  const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)
  if (!finite(props.balanceUsd)) return t('accountInsights.runway.noBalance')
  if (props.balanceUsd <= 0) return t('accountInsights.runway.empty')
  const { paceUsdPerHour, runwayHours } = model.value
  if (paceUsdPerHour === null) return t('accountInsights.runway.noData')
  if (paceUsdPerHour <= 0) return t('accountInsights.runway.noSpend')
  if (runwayHours === null) return t('accountInsights.runway.noData')
  return runwayHours >= 24_000 ? t('accountInsights.runway.overYears') : span(runwayHours)
})
const untilText = computed(() => {
  const hours = model.value.runwayHours
  if (hours === null || hours <= 0 || hours >= 24_000) return ''
  const until = new Date(now.value.getTime() + hours * 3_600_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  const time = `${pad(until.getHours())}:${pad(until.getMinutes())}`
  const dayGap = Math.round((new Date(until).setHours(0, 0, 0, 0) - new Date(now.value).setHours(0, 0, 0, 0)) / 86_400_000)
  if (dayGap === 0) return t('accountInsights.runway.untilTime', { time })
  if (dayGap === 1) return t('accountInsights.runway.untilTomorrow', { time })
  return t('accountInsights.runway.until', { date: `${until.getFullYear()}-${pad(until.getMonth() + 1)}-${pad(until.getDate())}` })
})
const note = computed(() => {
  const { paceUsdPerHour, paceSource, capacityUsd, cycleHours } = model.value
  const pace = paceUsdPerHour !== null && paceUsdPerHour > 0 && paceSource !== 'none'
    ? t('accountInsights.runway.pace', { basis: t(`accountInsights.runway.paceBases.${paceSource}`), amount: formatUsageMoney(paceUsdPerHour) })
    : ''
  const usual = capacityUsd !== null && cycleHours !== null ? t('accountInsights.runway.usualWallet', { amount: formatUsageMoney(capacityUsd), span: span(cycleHours, 'short') }) : ''
  return [pace, usual, t('accountInsights.runway.includesSubscription')].filter(Boolean)
})
const pulseLabel = computed(() => t(`accountInsights.runway.pulse.${model.value.pulse}`))
</script>

<style scoped>
.account-runway-figure > strong { position: relative; }
:root body .account-runway-figure .ag-spend-pulse:not(#ag):not(#ag) { position: absolute; top: calc(50% - 4px); right: calc(100% + 12px); }
/* The four paces stand between the walls of the bar they change. */
:root body .account-runway-basis:not(#ag):not(#ag) { width: 100%; }
/* Where that bar is too short for "Last 30 days", they stand out over both its ends by the same length. */
@media (min-width: 768px) { :root body .account-runway-basis:not(#ag):not(#ag) { --paces: max(100%, 29rem); width: var(--paces); max-width: none; margin-inline: calc((100% - var(--paces)) / 2); } }
/* The scale opens in the room between the bar and the words: what was pressed stays under the pointer. */
.account-runway > div[data-span='half'] { position: relative; }
:root body .account-runway :deep(.ag-meter-scale):not(#ag) { position: absolute; top: 100%; right: 0; left: 0; }
.account-runway-note > span { display: block; }
/* On a phone the answer is read like the statement that explains it (owner, 10 December 2026). */
@media (max-width: 639px) { :root body .account-runway-figure:not(#ag):not(#ag), :root body .account-runway-figure > strong:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* Opened, it keeps the air it has when it is closed between its last line and the button. */
.account-runway-how[open] { padding-bottom: var(--ag-space-04); }
</style>
