<template>
  <!-- Prices by the clock: where and on which days, then one record per period. Without a period there is nothing to set. -->
  <section class="time-pricing" :aria-label="t('admin.channels.form.timePricing')">
    <FieldBand v-show="modelValue.periods.length" :rooms="2">
      <FieldRoom :label="t('admin.channels.form.timezone')">
        <Select
          :model-value="modelValue.timezone"
          :options="timezoneOptions"
          :aria-label="t('admin.channels.form.timezone')"
          data-testid="time-pricing-timezone"
          searchable
          creatable
          @update:model-value="updateTimezone"
        />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.timePricingDayScope')">
        <Select
          :model-value="modelValue.weekdays_only"
          :options="dayScopeOptions"
          :aria-label="t('admin.channels.form.timePricingDayScope')"
          data-testid="time-pricing-day-scope"
          @update:model-value="updateDayScope"
        />
      </FieldRoom>
    </FieldBand>
    <FieldBand
      v-for="(period, index) in modelValue.periods"
      :key="index"
      :rooms="3"
      :index="index + 1"
      :headed="index > 0"
      :remove-label="t('admin.channels.form.removeTimePeriod')"
      :remove-testid="`remove-time-period-${index}`"
      @remove="removePeriod(index)"
    >
      <FieldRoom :label="t('admin.channels.form.startTime')" :control-id="`${inputIdPrefix}-start-${index}`">
        <input
          :id="`${inputIdPrefix}-start-${index}`"
          :value="period.start_time"
          type="text"
          inputmode="numeric"
          maxlength="8"
          placeholder="HH:mm:ss"
          pattern="[0-9]{2}:[0-9]{2}:[0-9]{2}"
          autocomplete="off"
          class="input"
          @input="updatePeriod(index, 'start_time', normalizeClockTime(($event.target as HTMLInputElement).value))"
        />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.endTime')" :control-id="`${inputIdPrefix}-end-${index}`">
        <input
          :id="`${inputIdPrefix}-end-${index}`"
          :value="period.end_time"
          type="text"
          inputmode="numeric"
          maxlength="8"
          placeholder="HH:mm:ss"
          pattern="[0-9]{2}:[0-9]{2}:[0-9]{2}"
          autocomplete="off"
          class="input"
          @input="updatePeriod(index, 'end_time', normalizeClockTime(($event.target as HTMLInputElement).value))"
        />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.multiplier')" :control-id="`${inputIdPrefix}-multiplier-${index}`">
        <input
          :id="`${inputIdPrefix}-multiplier-${index}`"
          :value="period.multiplier"
          type="number"
          min="0.01"
          step="0.01"
          class="input"
          @input="updatePeriod(index, 'multiplier', ($event.target as HTMLInputElement).value)"
          @blur="formatMultiplier(index, ($event.target as HTMLInputElement).value)"
        />
      </FieldRoom>
    </FieldBand>
    <div class="ag-floor">
      <button type="button" class="btn btn-secondary" data-testid="add-time-period" @click="addPeriod">
        <Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addTimePeriod') }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import FieldBand from './FieldBand.vue'
import FieldRoom from './FieldRoom.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  COMMON_TIMEZONES,
  formatTimezoneOffset,
  isValidTimePricingMultiplier,
  type TimePricingFormEntry,
  type TimePricingPeriodFormEntry,
} from './types'

const { t } = useI18n()

const props = defineProps<{ modelValue: TimePricingFormEntry }>()
const emit = defineEmits<{ 'update:modelValue': [value: TimePricingFormEntry] }>()
const inputIdPrefix = `time-pricing-${getCurrentInstance()?.uid}`

const timezoneOptions = COMMON_TIMEZONES.map(value => {
  const offset = formatTimezoneOffset(value)
  return { value, label: offset ? `${value} (${offset})` : value }
})

const dayScopeOptions = computed(() => [
  { value: false, label: t('admin.channels.form.timePricingEveryDay') },
  { value: true, label: t('admin.channels.form.timePricingWeekdaysOnly') },
])

function updateTimezone(value: string | number | boolean | null) {
  emit('update:modelValue', { ...props.modelValue, timezone: String(value ?? '') })
}

function updateDayScope(value: string | number | boolean | null) {
  emit('update:modelValue', { ...props.modelValue, weekdays_only: value === true })
}

function normalizeClockTime(value: string): string {
  const normalized = value.replace(/：/g, ':')
  return normalized === '24:00:00' ? '00:00:00' : normalized
}

function addPeriod() {
  emit('update:modelValue', {
    ...props.modelValue,
    periods: [
      ...props.modelValue.periods,
      { start_time: '', end_time: '', multiplier: '1.00' },
    ],
  })
}

function updatePeriod(index: number, field: keyof TimePricingPeriodFormEntry, value: string) {
  const periods = props.modelValue.periods.map((period, current) =>
    current === index ? { ...period, [field]: value } : period)
  emit('update:modelValue', { ...props.modelValue, periods })
}

function formatMultiplier(index: number, value: string) {
  if (!isValidTimePricingMultiplier(value)) return
  updatePeriod(index, 'multiplier', Number(value).toFixed(2))
}

function removePeriod(index: number) {
  emit('update:modelValue', {
    ...props.modelValue,
    periods: props.modelValue.periods.filter((_period, current) => current !== index),
  })
}
</script>

<style scoped>
:root body .time-pricing:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-rule); }
:root body .time-pricing > .ag-floor:not(#ag) { margin: 0; padding: 0; }
</style>
