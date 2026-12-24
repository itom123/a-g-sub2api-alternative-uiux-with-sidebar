<template>
  <!-- A section's title card (ag-composition.css §1): its name on the axis, a control filling each outer quarter. A side
       without a control stays empty, as its twin's answer. Level 2 carries the zone's squares; `plain` keeps the tag and
       takes the size of level 3. -->
  <header class="ag-title-card">
    <div class="ag-title-side"><slot name="left"><Select v-if="left" class="ag-fill" v-bind="bind(left)" @update:model-value="emit('update:left', $event as string)" /></slot></div>
    <component :is="`h${level}`" :id="titleId" :data-plain="plain || undefined"><BreakingText v-if="level === 4" :text="title" /><template v-else>{{ title }}</template></component>
    <div class="ag-title-side"><slot name="right"><Select v-if="right" class="ag-fill" v-bind="bind(right)" @update:model-value="emit('update:right', $event as string)" /></slot></div>
  </header>
</template>

<script setup lang="ts">
import BreakingText from './BreakingText.vue'
import Select from './Select.vue'

export interface TitleChoice {
  value: string
  options: Array<{ value: string; label: string }>
  /** The control's accessible name; the card shows only the chosen word. */
  label: string
  testid?: string
}
withDefaults(defineProps<{ title: string; titleId?: string; level?: 2 | 3 | 4; plain?: boolean; left?: TitleChoice; right?: TitleChoice }>(), {
  titleId: undefined, level: 3, plain: false, left: undefined, right: undefined,
})
const emit = defineEmits<{ 'update:left': [value: string]; 'update:right': [value: string] }>()
const bind = (choice: TitleChoice) => ({
  modelValue: choice.value, options: choice.options, searchable: false, ariaLabel: choice.label,
  'data-testid': choice.testid, 'data-value': choice.value,
})
</script>
