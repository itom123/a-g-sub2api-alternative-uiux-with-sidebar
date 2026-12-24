<template>
  <Select
    v-if="part === 'preset'"
    id="account-range-preset"
    class="ag-fill"
    :model-value="range.preset"
    :options="options"
    :searchable="false"
    :aria-label="t('accountInsights.range.label')"
    :title="t('accountInsights.range.localTimezone', { timezone: range.timezone })"
    data-testid="date-presets"
    :data-value="range.preset"
    @update:model-value="selectPreset($event as DashboardRange['preset'])"
  />
  <!-- The two dates of a custom range are two free fields under the title card. -->
  <div v-else-if="range.preset === 'custom' || invalid" class="ag-controls" data-testid="date-range-detail">
    <div v-if="range.preset === 'custom'" class="ag-tool-room">
      <input
        v-for="field in dateFields"
        :key="field.key"
        class="input"
        type="date"
        :value="range[field.key]"
        :aria-label="t(field.label)"
        :aria-invalid="invalid || undefined"
        :aria-describedby="invalid ? errorId : undefined"
        @change="updateDate(field.key, ($event.target as HTMLInputElement).value)"
      />
    </div>
    <p v-if="invalid" :id="errorId" class="account-range-error" role="alert">
      {{ t(range.preset === 'thisMonth' ? 'accountInsights.range.monthLimit' : 'accountInsights.range.invalid') }}
      <span v-if="appliedRange">{{ t('accountInsights.staleNotice', { start: appliedRange.startDate, end: appliedRange.endDate }) }}</span>
    </p>
  </div>
</template>
<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import { isDashboardRangeValid } from '../insights/dateRange'
import type { DashboardRange } from '../insights/types'
const props = withDefaults(defineProps<{ range: DashboardRange; appliedRange?: DashboardRange; part?: 'preset' | 'detail' }>(), { appliedRange: undefined, part: 'preset' })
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
const options = computed(() => PRESETS.map((preset) => ({ value: preset.value, label: t(preset.label) })))
const errorId = useId()
const invalid = computed(() => !isDashboardRangeValid(props.range))
function selectPreset(preset: DashboardRange['preset']) { if (preset !== props.range.preset) emit('update:range', { ...props.range, preset }) }
function updateDate(field: 'startDate' | 'endDate', value: string) { emit('update:range', { ...props.range, preset: 'custom', [field]: value }) }
</script>

