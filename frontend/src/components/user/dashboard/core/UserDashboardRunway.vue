<template>
  <!-- How long the balance lasts at the user's own pace (owner, 5 December: let users see their balance and their own
       analysis, and "twist" it to manage their money). The basis switch changes the daily spend it divides by. -->
  <section class="account-runway" data-testid="balance-runway" aria-labelledby="account-runway-title" :data-basis="basis">
    <div class="account-runway-head">
      <p id="account-runway-title" class="account-caption">{{ t('accountInsights.runway.title') }}</p>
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
    </div>
    <p class="account-runway-figure" data-testid="runway-days">
      <strong>{{ headline }}</strong>
      <span v-if="untilText">{{ untilText }}</span>
    </p>
    <OpsMeter
      v-if="days !== null"
      :value="share"
      :tone="tone"
      :ticks="RUNWAY_TICKS"
      :scale="scale"
      :label="t('accountInsights.runway.title')"
      :value-text="headline"
      data-testid="runway-meter"
    />
    <p class="account-runway-note">{{ note }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import OpsMeter, { type MeterTone } from '@/views/admin/ops/components/OpsMeter.vue'
import { formatUsageMoney } from '@/utils/usageDisplay'

const props = withDefaults(defineProps<{
  /** Ledger USD, like every amount on the page; the ratio is the same in any currency. */
  balanceUsd?: number | null
  todayUsd?: number | null
  rangeUsd?: number | null
  rangeDays?: number | null
  rolling30Usd?: number | null
}>(), { balanceUsd: null, todayUsd: null, rangeUsd: null, rangeDays: null, rolling30Usd: null })

const { t } = useI18n()
type Basis = 'range' | 'rolling30' | 'today'
const BASES: Basis[] = ['range', 'rolling30', 'today']
const STORAGE_KEY = 'account-insights:runway-basis'
// The bar reads 0 to 90 days, with lines at a week and a month: under a week is an alert, under a month a warning.
const HORIZON = 90
const RUNWAY_TICKS = [(7 / HORIZON) * 100, (30 / HORIZON) * 100]

function savedBasis(): Basis {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return BASES.includes(value as Basis) ? (value as Basis) : 'range'
  } catch {
    return 'range'
  }
}
const basis = ref<Basis>(savedBasis())
function setBasis(value: Basis) {
  basis.value = value
  try { localStorage.setItem(STORAGE_KEY, value) } catch { /* private mode: the choice lasts for this visit */ }
}

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)
/** Spend per day on the chosen basis, in ledger USD; null when the basis has no data. */
const dailyUsd = computed<number | null>(() => {
  if (basis.value === 'range') return finite(props.rangeUsd) && finite(props.rangeDays) && props.rangeDays > 0 ? props.rangeUsd / props.rangeDays : null
  if (basis.value === 'rolling30') return finite(props.rolling30Usd) ? props.rolling30Usd / 30 : null
  return finite(props.todayUsd) ? props.todayUsd : null
})
/** Days the balance lasts; null when it can't be said (no balance, or no spend to divide by). */
const days = computed<number | null>(() => {
  if (!finite(props.balanceUsd)) return null
  if (props.balanceUsd <= 0) return 0
  const daily = dailyUsd.value
  return daily !== null && daily > 0 ? props.balanceUsd / daily : null
})
const share = computed(() => (days.value === null ? 0 : (Math.min(days.value, HORIZON) / HORIZON) * 100))
const tone = computed<MeterTone>(() => {
  if (days.value === null) return 'unknown'
  if (days.value < 7) return 'crit'
  if (days.value < 30) return 'warn'
  return 'good'
})
const scale = computed(() => [
  { at: 0, label: '0' },
  { at: RUNWAY_TICKS[0]!, label: t('accountInsights.runway.days', { count: 7 }) },
  { at: RUNWAY_TICKS[1]!, label: t('accountInsights.runway.days', { count: 30 }) },
  { at: 100, label: t('accountInsights.runway.horizon', { count: HORIZON }) },
])
const headline = computed(() => {
  if (!finite(props.balanceUsd)) return t('accountInsights.runway.noBalance')
  if (props.balanceUsd <= 0) return t('accountInsights.runway.empty')
  if (dailyUsd.value === null) return t('accountInsights.runway.noData')
  if (dailyUsd.value <= 0) return t('accountInsights.runway.noSpend')
  const value = days.value!
  return value >= 1000 ? t('accountInsights.runway.overYears') : t('accountInsights.runway.about', { count: value < 10 ? Math.round(value * 10) / 10 : Math.round(value) })
})
const untilText = computed(() => {
  if (days.value === null || days.value <= 0 || days.value >= 1000) return ''
  const until = new Date(Date.now() + days.value * 86_400_000)
  const date = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`
  return t('accountInsights.runway.until', { date })
})
const note = computed(() => {
  const daily = dailyUsd.value
  const pace = daily !== null && daily > 0 ? t('accountInsights.runway.pace', { amount: formatUsageMoney(daily), basis: t(`accountInsights.runway.paceBases.${basis.value}`) }) : ''
  return [pace, t('accountInsights.runway.includesSubscription')].filter(Boolean).join(' · ')
})
</script>
