<template>
  <!-- One thing that a change of many rows can touch. It is touched only while its switch is on; its field keeps its place
       either way, so the dialog never changes its size. -->
  <div class="ag-bulk-field">
    <SettingRow :label="label" :control-id="controlId">
      <Toggle :id="controlId" v-model="on" compact :aria-label="switchLabel || label" :data-test="test" />
    </SettingRow>
    <slot />
  </div>
</template>

<script setup lang="ts">
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'

defineProps<{
  label: string
  controlId: string
  /** The switch's accessible name when the label alone does not say what it does. */
  switchLabel?: string
  test?: string
}>()
const on = defineModel<boolean>({ required: true })
</script>

<style scoped>
.ag-bulk-field { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: var(--ag-space-03); min-width: 0; padding: var(--ag-space-06); }
.ag-bulk-field > :slotted(*) { width: 100%; }
@media (max-width: 767px) { .ag-bulk-field { padding: var(--ag-space-05); } }
</style>
