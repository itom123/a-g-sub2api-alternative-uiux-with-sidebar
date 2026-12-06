<template>
  <div class="account-control" data-testid="date-presets">
    <!-- Seven ranges as one segmented control of equal segments (ag-system.css §15); on phones they sit in rows of four
         on one column grid. The head matches the refresh card's, so both controls start on the same line. -->
    <div class="account-control-head"><p id="account-range-label" class="account-control-label">{{ t('accountInsights.range.label') }}</p></div>
    <div id="account-range-preset" class="ag-segmented" role="group" aria-labelledby="account-range-label" :data-value="range.preset">
      <button
        v-for="preset in PRESETS"
        :key="preset.value"
        type="button"
        :aria-pressed="range.preset === preset.value"
        :data-preset="preset.value"
        @click="selectPreset(preset.value)"
      >
        {{ t(preset.label) }}
      </button>
    </div>
    <div v-if="range.preset === 'custom'" class="account-custom-range">
      <label>{{ t('accountInsights.range.start') }}<input class="input" type="date" :value="range.startDate" @change="updateDate('startDate', ($event.target as HTMLInputElement).value)" /></label>
      <label>{{ t('accountInsights.range.end') }}<input class="input" type="date" :value="range.endDate" @change="updateDate('endDate', ($event.target as HTMLInputElement).value)" /></label>
    </div>
    <p class="account-control-caption">{{ t('accountInsights.range.localTimezone', { timezone: range.timezone }) }}</p>
    <p v-if="invalid" class="account-control-caption" role="alert">{{ t('accountInsights.range.invalid') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DashboardRange } from '../insights/types'
const props = defineProps<{ range: DashboardRange }>()
const emit = defineEmits<{ 'update:range': [range: DashboardRange] }>()
const { t } = useI18n()
const PRESETS: { value: DashboardRange['preset']; label: string }[] = [
  { value: 'today', label: 'accountInsights.range.today' },
  { value: '7d', label: 'accountInsights.range.sevenDays' },
  { value: 'thisWeek', label: 'accountInsights.range.thisWeek' },
  { value: 'lastWeek', label: 'accountInsights.range.lastWeek' },
  { value: 'thisMonth', label: 'accountInsights.range.thisMonth' },
  { value: '30d', label: 'accountInsights.range.thirtyDays' },
  { value: 'custom', label: 'accountInsights.range.custom' },
]
const invalid = computed(() => {
  if (props.range.preset !== 'custom') return false
  const start = Date.parse(`${props.range.startDate}T00:00:00`)
  const end = Date.parse(`${props.range.endDate}T00:00:00`)
  return !Number.isFinite(start) || !Number.isFinite(end) || end < start || Math.floor((end - start) / 86400000) + 1 > 30
})
function selectPreset(preset: DashboardRange['preset']) { if (preset !== props.range.preset) emit('update:range', { ...props.range, preset }) }
function updateDate(field: 'startDate' | 'endDate', value: string) { emit('update:range', { ...props.range, preset: 'custom', [field]: value }) }
</script>
