<script setup lang="ts">
import { useId } from 'vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import { useI18n } from 'vue-i18n'
import QuotaNotifyToggle from './QuotaNotifyToggle.vue'
import type { QuotaThresholdType, QuotaResetMode } from '@/constants/account'

const fieldId = useId()

const { t, locale } = useI18n()

const props = defineProps<{
  dim: 'daily' | 'weekly' | 'total'
  label: string
  limit: number | null
  quotaNotifyGlobalEnabled: boolean
  notifyEnabled: boolean | null
  notifyThreshold: number | null
  notifyThresholdType: QuotaThresholdType | null
  // Reset mode (only for daily/weekly, null for total)
  resetMode: QuotaResetMode | null
  resetHour: number | null
  resetDay: number | null  // weekly only
  resetTimezone: string | null
  hintRolling: string
  hintFixed: string
  // Shared options passed from parent
  hourOptions: number[]
  dayOptions: { value: number; key: string }[]
  timezoneOptions?: string[]
}>()

const emit = defineEmits<{
  'update:limit': [value: number | null]
  'update:notifyEnabled': [value: boolean | null]
  'update:notifyThreshold': [value: number | null]
  'update:notifyThresholdType': [value: QuotaThresholdType | null]
  'update:resetMode': [value: QuotaResetMode | null]
  'update:resetHour': [value: number | null]
  'update:resetDay': [value: number | null]
  'update:resetTimezone': [value: string | null]
}>()

const hasResetMode = props.dim !== 'total'
// The day shares its line with the hour, so it is written short. 4 January 2026 is a Sunday, day 0.
const shortDay = (day: number) => new Intl.DateTimeFormat(locale?.value, { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + day))

const onModeChange = (e: Event) => {
  const val = (e.target as HTMLSelectElement).value as QuotaResetMode
  emit('update:resetMode', val)
  if (val === 'fixed') {
    if (props.resetHour == null) emit('update:resetHour', 0)
    if (props.dim === 'weekly' && props.resetDay == null) emit('update:resetDay', 1)
    if (!props.resetTimezone) emit('update:resetTimezone', 'UTC')
  }
}

function getTimezoneOffsetLabel(tz: string): string {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
    const parts = dtf.formatToParts(new Date())
    const tzPart = parts.find(p => p.type === 'timeZoneName')
    return tzPart ? (tzPart.value === 'GMT' ? 'GMT+0' : tzPart.value) : ''
  } catch {
    return ''
  }
}
</script>

<template>
  <!-- One limit: how much, when it starts again, when to warn. -->
  <div class="quota-dimension">
    <div>
      <label :for="`${fieldId}-limit`" class="input-label">{{ label }}</label>
      <div class="relative">
        <span class="absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true">¥</span>
        <CurrencyInput
          :id="`${fieldId}-limit`"
          :model-value="limit"
          min="0"
          step="0.01"
          class="input pl-8"
          :placeholder="t('admin.accounts.quotaLimitPlaceholder')"
          @update:model-value="emit('update:limit', $event === '' ? null : $event)"
        />
      </div>
      <p v-if="!hasResetMode" class="input-hint">{{ hintRolling }}</p>
    </div>

    <template v-if="hasResetMode">
      <div>
        <label :for="`${fieldId}-reset-mode`" class="input-label">{{ t('admin.accounts.quotaResetMode') }}</label>
        <select :id="`${fieldId}-reset-mode`" :value="resetMode || 'rolling'" class="input" @change="onModeChange">
          <option value="rolling">{{ t('admin.accounts.quotaResetModeRolling') }}</option>
          <option value="fixed">{{ t('admin.accounts.quotaResetModeFixed') }}</option>
        </select>
        <p class="input-hint">{{ resetMode === 'fixed' ? hintFixed : hintRolling }}</p>
      </div>
      <template v-if="resetMode === 'fixed'">
        <!-- The day stands beside the hour, so that the rows of day and week stay level. -->
        <div>
          <label :for="`${fieldId}-reset-hour`" class="input-label">{{ t('admin.accounts.quotaResetHour') }}</label>
          <div :class="dim === 'weekly' && 'quota-when'">
            <select v-if="dim === 'weekly'" :aria-label="t('admin.accounts.quotaWeeklyResetDay')" :value="resetDay ?? 1" class="input" @change="emit('update:resetDay', Number(($event.target as HTMLSelectElement).value))">
              <option v-for="d in dayOptions" :key="d.value" :value="d.value" :aria-label="t('admin.accounts.dayOfWeek.' + d.key)">{{ shortDay(d.value) }}</option>
            </select>
            <select :id="`${fieldId}-reset-hour`" :value="resetHour ?? 0" class="input" @change="emit('update:resetHour', Number(($event.target as HTMLSelectElement).value))">
              <option v-for="h in hourOptions" :key="h" :value="h">{{ String(h).padStart(2, '0') }}:00</option>
            </select>
          </div>
        </div>
      </template>
    </template>

    <!-- One time zone serves both resets: it stands once, in the room that has none. -->
    <div v-if="timezoneOptions?.length">
      <label :for="`${fieldId}-reset-timezone`" class="input-label">{{ t('admin.accounts.quotaResetTimezone') }}</label>
      <select :id="`${fieldId}-reset-timezone`" :value="resetTimezone || 'UTC'" class="input" @change="emit('update:resetTimezone', ($event.target as HTMLSelectElement).value)">
        <!-- The city says it all in a third of the dialog; the zone's whole name is its title. -->
        <option v-for="tz in timezoneOptions" :key="tz" :value="tz" :title="tz">{{ tz.split('/').pop()?.replace(/_/g, ' ') }} ({{ getTimezoneOffsetLabel(tz) }})</option>
      </select>
    </div>

    <QuotaNotifyToggle
      v-if="quotaNotifyGlobalEnabled && limit && limit > 0"
      :enabled="notifyEnabled"
      :threshold="notifyThreshold"
      :threshold-type="notifyThresholdType"
      @update:enabled="emit('update:notifyEnabled', $event)"
      @update:threshold="emit('update:notifyThreshold', $event)"
      @update:threshold-type="emit('update:notifyThresholdType', $event)"
    />
  </div>
</template>

<style scoped>
.quota-dimension { display: grid; align-content: start; gap: var(--ag-gap-field); padding: var(--ag-pad-room); }
.quota-when { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-space-03); }
</style>
