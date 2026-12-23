<template>
  <div class="account-control" data-testid="date-presets">
    <!-- Show all seven ranges. Use the longest translated label to set the column count. -->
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
      <label v-for="field in dateFields" :key="field.key">
        {{ t(field.label) }}
        <input
          class="input"
          type="date"
          :value="range[field.key]"
          :aria-invalid="invalid || undefined"
          :aria-describedby="invalid ? errorId : undefined"
          @change="updateDate(field.key, ($event.target as HTMLInputElement).value)"
        />
      </label>
    </div>
    <p class="account-control-caption">{{ t('accountInsights.range.localTimezone', { timezone: range.timezone }) }}</p>
    <p v-if="invalid" :id="errorId" class="account-control-caption" role="alert">
      {{ t(range.preset === 'thisMonth' ? 'accountInsights.range.monthLimit' : 'accountInsights.range.invalid') }}
      <span v-if="appliedRange">{{ t('accountInsights.staleNotice', { start: appliedRange.startDate, end: appliedRange.endDate }) }}</span>
    </p>
  </div>
</template>
<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { isDashboardRangeValid } from '../insights/dateRange'
import type { DashboardRange } from '../insights/types'
const props = defineProps<{ range: DashboardRange; appliedRange?: DashboardRange }>()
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
const dateFields = [
  { key: 'startDate', label: 'accountInsights.range.start' },
  { key: 'endDate', label: 'accountInsights.range.end' },
] as const
const errorId = useId()
const invalid = computed(() => !isDashboardRangeValid(props.range))
function selectPreset(preset: DashboardRange['preset']) { if (preset !== props.range.preset) emit('update:range', { ...props.range, preset }) }
function updateDate(field: 'startDate' | 'endDate', value: string) { emit('update:range', { ...props.range, preset: 'custom', [field]: value }) }
</script>
