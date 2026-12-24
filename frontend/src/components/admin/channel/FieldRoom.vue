<template>
  <!-- One editable figure: its name above, its value on the same centre. The room is the control: no box inside it. -->
  <div class="field-room">
    <component :is="controlId ? 'label' : 'span'" :for="controlId" class="field-room-name">{{ label }}</component>
    <slot />
    <p v-if="error" class="field-room-note" data-error role="alert">{{ error }}</p>
    <p v-else-if="note !== undefined" class="field-room-note" :title="noteTitle">{{ note }}</p>
    <p v-if="hint" class="input-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label: string
  controlId?: string
  hint?: string
  /** A small line under the value. Give '' to keep its line, so the values of a band stay on one height. */
  note?: string
  noteTitle?: string
  error?: string
}>()
</script>

<style scoped>
.field-room { display: flex; flex-direction: column; justify-content: flex-end; min-width: 0; background: var(--ag-paper); text-align: center; }
:root body .field-room-name:not(#ag) { display: block; margin: 0; padding: 8px 4px 0; font-size: var(--ag-type-caption); font-weight: 400; line-height: 16px; text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .field-room-note:not(#ag) { min-height: 24px; margin: 0; padding: 0 4px 8px; font-size: var(--ag-type-caption); line-height: 16px; font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .field-room :deep(:is(.input, .select-trigger)):not(#ag) { width: 100%; height: var(--ag-control); min-height: var(--ag-control); margin: 0; padding: 0 8px; border: 0 !important; background: transparent !important; font-size: var(--ag-type-body); font-variant-numeric: tabular-nums; text-align: center; text-overflow: ellipsis; }
:root body .field-room :deep(.select-trigger):not(#ag) { position: relative; justify-content: center; }
/* The arrow hangs at the wall: a long value ends before it, and a short one stands on the axis (stronger than the shared padding of lists in forms). */
:root body .field-room :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { padding: 0 32px; }
/* The clear mark takes its room on both sides, so the value stays on the axis of its name. */
:root body .field-room :deep(.select-has-clear .select-value):not(#ag) { padding-inline: var(--ag-g-31); }
@container (max-width: 39.99rem) {
  :root body .field-room :deep(.select-has-clear .select-value):not(#ag) { padding-inline: 25px; }
  :root body .field-room :deep(.select-clear):not(#ag) { inset-inline-end: 26px; }
}
:root body .field-room :deep(.select-value):not(#ag) { flex: 0 1 auto; text-align: center; }
:root body .field-room :deep(.select-icon):not(#ag) { position: absolute; top: 50%; right: 8px; margin: 0; transform: translateY(-50%); }
/* On phones a hint opens inside its room (ag-overlays.css §7): the words keep off the frame, and the neighbours keep their line. */
@media (max-width: 767px) {
  :root body .field-room:is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { padding: 4px 12px 12px; word-break: normal; line-break: strict; }
  .field-room:is(:hover, :has(:focus-visible)):has(> .input-hint) + .field-room, .field-room:has(+ .field-room:is(:hover, :has(:focus-visible)) > .input-hint) { justify-content: flex-start; }
}
.field-room:has(> [data-error]) { outline: 1px solid var(--ag-crit); outline-offset: -5px; }
:root body .field-room-note[data-error]:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The whole room answers the pointer and the keyboard; a wrong value marks it too. */
:root body .field-room :deep(:is(.input, .select-trigger)):not(#ag):not(#ag) { outline: 0 !important; box-shadow: none !important; }
.field-room:has(:is(.input, .select-trigger):is(:hover, :focus, [aria-expanded='true']):not(:disabled)) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
.field-room:has([aria-invalid='true']) { outline: 1px solid var(--ag-crit); outline-offset: -5px; }
:root body .field-room :deep(.input[aria-invalid='true']):not(#ag) { color: var(--ag-crit-ink) !important; }
</style>
