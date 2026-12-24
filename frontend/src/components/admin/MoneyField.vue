<template>
  <!-- An amount says its unit at the left wall of its own field; what acts on the whole amount ("all") is the field's last
       room at the right. -->
  <div class="ag-money" :class="{ 'ag-money-act': $slots.default }">
    <span aria-hidden="true">¥</span>
    <CurrencyInput v-bind="$attrs" type="number" class="input" :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" />
    <slot />
  </div>
</template>

<script setup lang="ts">
import CurrencyInput from '@/components/common/CurrencyInput.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ modelValue?: number | string | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: any] }>()
</script>

<style scoped>
.ag-money { position: relative; }
.ag-money > span { position: absolute; top: 0; left: 0; display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); pointer-events: none; }
:root body .ag-money > .input:not(#ag):not(#ag) { padding-inline-start: var(--ag-control); }
:root body .ag-money-act > .input:not(#ag):not(#ag) { padding-inline-end: 80px; }
.ag-money > :slotted(button) { position: absolute; top: 0; right: 0; width: 64px; height: var(--ag-control); border-left: 1px solid var(--ag-rule); }
.ag-money > :slotted(button:is(:hover, :focus-visible):enabled) { outline: 1px solid currentColor; outline-offset: -5px; }
.ag-money > :slotted(button:disabled) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent); }
</style>
