<template>
  <!-- The new value of one thing that a bulk edit changes. -->
  <div class="bulk-input">
    <div v-if="field.kind === 'choice'" class="ag-segmented w-full" role="group" :aria-label="field.label">
      <button v-for="option in field.options" :key="String(option.value)" type="button" :aria-pressed="value === option.value" :data-test="`${field.key}-${option.value}`" @click="value = option.value">{{ option.label }}</button>
    </div>
    <Select v-else-if="field.kind === 'select'" v-model="value" :options="field.options" :disabled="disabled" :aria-label="field.label" :data-test="`${field.key}-input`" />
    <div v-else-if="field.kind === 'switch'" class="bulk-switch">
      <Toggle v-model="value" compact :disabled="disabled" :aria-label="field.label" :data-test="`${field.key}-input`" />
    </div>
    <template v-else-if="field.kind !== 'groups' && field.kind !== 'slot'">
      <label v-if="field.none" class="bulk-none">
        <input v-model="emptied" type="checkbox" class="checkbox" :data-test="`${field.key}-none`" />
        {{ field.none }}
      </label>
      <template v-if="!emptied">
        <MoneyField v-if="field.kind === 'money'" v-model="value" :step="field.whole ? 1 : 'any'" :whole="field.whole" :min="field.whole ? 1 : field.min ?? 0" :aria-label="field.label" :data-test="`${field.key}-input`" />
        <input v-else-if="field.kind === 'moment'" v-model="value" type="datetime-local" max="9999-12-31T23:59" class="input" :aria-label="field.label" :data-test="`${field.key}-input`" />
        <input v-else-if="field.kind === 'number'" v-model="value" type="number" :min="field.min" :max="field.max" :step="field.integer ? 1 : field.step ?? 'any'" class="input" :aria-label="field.label" :data-test="`${field.key}-input`" />
        <textarea v-else-if="field.lines" v-model="value" :rows="field.lines" :maxlength="field.maxLength" class="input bulk-lines" :aria-label="field.label" :data-test="`${field.key}-input`" />
        <input v-else v-model="value" type="text" autocomplete="off" :maxlength="field.maxLength" class="input" :aria-label="field.label" :data-test="`${field.key}-input`" />
      </template>
    </template>
    <template v-else-if="field.kind === 'groups'">
      <div class="ag-segmented w-full" role="group" :aria-label="field.label">
        <button v-for="mode in groupModes(field)" :key="mode" type="button" :aria-pressed="value.mode === mode" :data-test="`${field.key}-${mode}`" @click="value = { ...value, mode }">{{ t(`bulk.modes.${mode}`) }}</button>
      </div>
      <GroupSelector :model-value="value.ids" :groups="field.groups" hide-label role="group" :aria-label="field.label" @update:model-value="(ids: number[]) => { value = { ...value, ids } }" />
    </template>
    <p v-if="field.hint" class="input-hint" data-keep>{{ field.hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import GroupSelector from '@/components/common/GroupSelector.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import MoneyField from '@/components/admin/MoneyField.vue'
import { groupModes, type BulkField } from './bulkFields'

defineProps<{ field: BulkField; disabled?: boolean }>()
const value = defineModel<any>({ required: true })
const emptied = defineModel<boolean>('emptied', { default: false })
const { t } = useI18n()
</script>

<style scoped>
.bulk-input { display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; gap: var(--ag-gap-set); min-width: 0; }
.bulk-input > * { width: 100%; }
.bulk-switch { display: flex; align-items: center; justify-content: flex-end; min-height: var(--ag-control); }
.bulk-none { display: flex; align-items: center; gap: var(--ag-gap-icon); min-height: var(--ag-control); cursor: pointer; }
:root body .bulk-input > .input-hint:not(#ag) { margin: 0; }
:root body .bulk-input > textarea.bulk-lines:not(#ag):not(#ag) { display: block; height: auto !important; padding: var(--ag-space-03) var(--ag-space-05); line-height: var(--ag-lead-body); text-align: left; resize: vertical; }
@media (max-width: 639px) { .bulk-switch { justify-content: flex-start; } }
</style>
