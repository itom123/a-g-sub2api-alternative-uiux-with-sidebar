<template>
  <!-- Views of one page as underlined words (ag-composition.css §5). Arrow keys, Home and End move between them. A view
       that hides a problem says so on its tab: folding detail away must never fold away a warning. -->
  <div class="ag-view-tabs" role="tablist" :aria-label="label" @keydown="navigateOptions">
    <button
      v-for="tab in tabs"
      :id="`${idBase}-tab-${tab.value}`"
      :key="tab.value"
      type="button"
      role="tab"
      class="ag-view-tab"
      :aria-selected="modelValue === tab.value"
      :aria-controls="`${idBase}-panel-${tab.value}`"
      :tabindex="modelValue === tab.value ? 0 : -1"
      :data-value="tab.value"
      :data-testid="tab.testid"
      v-bind="tab.attrs"
      @click="emit('update:modelValue', tab.value)"
    >
      <slot name="tab" :tab="tab">{{ tab.label }}</slot><span v-if="tab.count || (tab.count === 0 && showZero)" class="ag-view-tab-count">{{ tab.count }}</span><span v-if="tab.alert" class="ag-view-tab-alert badge" :class="tab.alert.tone === 'crit' ? 'badge-danger' : 'badge-warning'" :data-tone="tab.alert.tone"><span class="ag-view-tab-alert-text">{{ tab.alert.text }}</span></span>
    </button>
  </div>
</template>

<script setup lang="ts" generic="Value extends string">
import { navigateOptions } from '@/utils/optionNavigation'

defineProps<{
  modelValue: Value
  tabs: Array<{ value: Value; label: string; testid?: string; attrs?: Record<string, string>; count?: number; alert?: { tone: 'warn' | 'crit'; text: string } }>
  /** Say "0" too, where none is the news. */
  showZero?: boolean
  /** The accessible name of the group of views. */
  label: string
  /** Panels carry `${idBase}-panel-${value}` and are labelled by `${idBase}-tab-${value}`. */
  idBase: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Value] }>()
</script>
