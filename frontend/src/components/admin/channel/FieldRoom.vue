<template>
  <!-- One editable figure: its name above its value, both 16px from the left wall (Carbon, fluid input), or on the
       dialog's own line where the room touches its wall (--field-start, FieldBand.vue). The room is the control: no box
       inside it. -->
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
.field-room { display: flex; flex-direction: column; justify-content: flex-end; min-width: 0; background: var(--ag-paper); }
:root body .field-room-name:not(#ag) { display: block; margin: 0; padding: var(--ag-space-03) var(--ag-pad-x) 0 var(--field-start, var(--ag-pad-x)); font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); text-align: start; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .field-room-note:not(#ag) { min-height: var(--ag-size-xs); margin: 0; padding: 0 var(--ag-pad-x) var(--ag-space-03) var(--field-start, var(--ag-pad-x)); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .field-room :deep(:is(.input, .select-trigger)):not(#ag) { width: 100%; height: var(--ag-control); min-height: var(--ag-control); margin: 0; padding: 0 var(--ag-pad-x) 0 var(--field-start, var(--ag-pad-x)); border: 0 !important; background: transparent !important; font-size: var(--ag-type-reading); font-variant-numeric: tabular-nums; text-align: start; text-overflow: ellipsis; }
:root body .field-room :deep(.select-trigger):not(#ag) { position: relative; justify-content: flex-start; }
/* The arrow ends as far from its wall as the words begin, and a long value ends before it (stronger than the shared
   padding of lists in forms). */
:root body .field-room :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { padding: 0 calc(var(--field-stop, var(--ag-pad-x)) + var(--ag-icon-control) + var(--ag-gap-icon)) 0 var(--field-start, var(--ag-pad-x)); }
:root body .field-room :deep(.select-has-clear .select-value):not(#ag) { padding-inline-end: var(--ag-space-06); }
:root body .field-room :deep(.select-value):not(#ag) { flex: 1 1 auto; min-width: 0; text-align: start; }
:root body .field-room :deep(.select-icon):not(#ag) { position: absolute; top: 50%; right: var(--field-stop, var(--ag-pad-x)); margin: 0; transform: translateY(-50%); }
/* A hint that fits beside the name stands on the name's own line, off the wall (utils/fieldHints.ts). */
:root body .field-room > .input-hint[data-beside]:not(#ag):not(#ag):not(#ag):not(#ag) { padding: var(--ag-space-03) var(--field-stop, var(--ag-pad-x)) 0 0; line-height: var(--ag-lead-caption); }
/* On phones a hint opens inside its room (ag-overlays.css §7): the words keep off the frame, and the neighbours keep their line. */
@media (max-width: 767px) {
  :root body .field-room:is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { padding: var(--ag-space-02) var(--ag-pad-x) var(--ag-space-04); word-break: normal; line-break: strict; }
  .field-room:is(:hover, :has(:focus-visible)):has(> .input-hint) + .field-room, .field-room:has(+ .field-room:is(:hover, :has(:focus-visible)) > .input-hint) { justify-content: flex-start; }
}
.field-room:has(> [data-error]) { outline: var(--ag-focus) solid var(--ag-crit); outline-offset: calc(-2 * var(--ag-focus)); }
:root body .field-room-note[data-error]:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The room is the field: its surface answers the pointer, the focus ring lies inside it, and a wrong value marks it. */
:root body .field-room :deep(:is(.input, .select-trigger)):not(#ag):not(#ag) { outline: 0 !important; box-shadow: none !important; }
.field-room:has(:is(.input, .select-trigger):hover:not(:disabled)) { background: var(--ag-hover); }
.field-room:has(:is(.input, .select-trigger):is(:focus, [aria-expanded='true'])) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-2 * var(--ag-focus)); }
.field-room:has([aria-invalid='true']) { outline: var(--ag-focus) solid var(--ag-crit); outline-offset: calc(-2 * var(--ag-focus)); }
:root body .field-room :deep(.input[aria-invalid='true']):not(#ag) { color: var(--ag-crit-ink) !important; }
</style>
