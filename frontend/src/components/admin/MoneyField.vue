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
/* The sign starts where every value starts, 16px in, and its amount stands 8px after it (¥ is 8px wide). */
.ag-money > span { position: absolute; top: 0; left: calc(var(--ag-line) + var(--ag-pad-x)); display: flex; align-items: center; height: var(--ag-control); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); pointer-events: none; }
:root body .ag-money > .input:not(#ag):not(#ag) { width: 100%; padding-inline-start: var(--ag-space-07); }
:root body .ag-money-act > .input:not(#ag):not(#ag) { padding-inline-end: var(--ag-space-11); }
/* What acts on the whole amount is a room of the field: its surface answers, its ring lies inside the field's line. */
:root body .ag-money > :slotted(button) { position: absolute; top: 0; right: 0; width: var(--ag-space-10); height: var(--ag-control); border: 1px solid transparent !important; border-left-color: var(--ag-wall) !important; background-clip: padding-box; }
:root body .ag-money > :slotted(button:hover:enabled) { background-color: var(--ag-hover); }
:root body .ag-money > :slotted(button:focus-visible) { outline-offset: calc(var(--ag-focus) * -1); }
.ag-money > :slotted(button:disabled) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent); }
</style>
