<template>
  <button
    type="button"
    @click="toggle"
    class="ag-switch"
    role="switch"
    :aria-checked="!!modelValue"
  >
    <!-- A golden-rectangle switch (ag-system.css §15): track and knob show the state, the word follows. -->
    <span class="ag-switch-track" aria-hidden="true"><span class="ag-switch-knob" /></span>
    <span v-if="!compact" class="ag-switch-label">
      <slot>{{ t(modelValue ? 'common.enabled' : 'common.disabled') }}</slot>
    </span>
  </button>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const props = defineProps<{
  modelValue: boolean | null | undefined
  compact?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

function toggle() {
  emit('update:modelValue', !props.modelValue)
}
</script>
