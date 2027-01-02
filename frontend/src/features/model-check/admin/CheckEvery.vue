<template>
  <!-- A number of hours or days. The value is always in hours. -->
  <span class="check-every" role="group" :aria-label="label">
    <input :id="controlId" type="number" min="1" :max="unit === 1 ? MOST : MOST / 24" step="1" class="input" :value="Number.isNaN(hours) ? '' : hours / unit" :disabled="disabled" :aria-label="controlId ? undefined : label" @input="set(($event.target as HTMLInputElement).value, unit)" />
    <Select :model-value="unit" :options="[{ value: 1, label: copy.units.hours }, { value: 24, label: copy.units.days }]" :disabled="disabled" :aria-label="label" @update:model-value="set(Number.isNaN(hours) ? '' : String(hours / unit), Number($event))" />
  </span>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import Select from '@/components/common/Select.vue'
import { MOST } from './schedule'
import { useAdminCopy } from './messages'

defineProps<{ label: string; controlId?: string; disabled?: boolean }>()
const hours = defineModel<number>({ required: true })
const copy = useAdminCopy()
const unit = ref(1)
/** Whole days stand as days, unless the unit was chosen by hand. */
let written: number | undefined
watch(hours, value => { if (!Object.is(value, written)) unit.value = value % 24 ? 1 : 24 }, { immediate: true })
/** What is no whole number becomes NaN, and the section says what is wrong. */
function set(text: string, by: number) {
  const number = Number(text)
  unit.value = by
  written = text.trim() && Number.isInteger(number) ? number * by : NaN
  hours.value = written
}
</script>
