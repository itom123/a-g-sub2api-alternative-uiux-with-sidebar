<template>
  <button
    ref="root"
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
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const props = defineProps<{
  modelValue: boolean | null | undefined
  compact?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

// The row around a switch is named here, because a stylesheet that looks for it (div:has(> .ag-switch) > *) makes the
// browser restyle the whole page at every change on it.
const root = ref<HTMLElement | null>(null)
let row: HTMLElement | null = null
onMounted(() => {
  row = root.value?.parentElement ?? null
  row?.setAttribute('data-switch-row', '')
})
onBeforeUnmount(() => {
  if (row && ![...row.children].some(child => child !== root.value && child.classList.contains('ag-switch'))) row.removeAttribute('data-switch-row')
})

function toggle() {
  emit('update:modelValue', !props.modelValue)
}
</script>
