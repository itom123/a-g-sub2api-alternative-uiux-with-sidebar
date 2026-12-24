<template>
  <!-- The rows that are chosen, as the floor of their list: how many at the left wall, what can be done with them, and letting
       go of them at the right wall. What destroys stands last among the acts. It opens under the rows, so that none of them
       moves away from the pointer that chooses; where the page itself scrolls it stays at the foot of the window. -->
  <div class="ag-tool-room ag-selection-rooms" role="group" :aria-label="label">
    <p role="status" :title="hint">{{ label }}</p>
    <slot />
    <button type="button" class="btn btn-secondary" data-test="clear-selection" @click="emit('clear')">{{ t('admin.subscriptions.bulk.clearSelection') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  /** How many of what: "3 users selected". */
  label: string
  /** What limits the selection, for the pointer. */
  hint?: string
}>()
const emit = defineEmits<{ clear: [] }>()
const { t } = useI18n()
</script>

<style scoped>
.ag-selection-rooms { flex: none; border-top: 1px solid var(--ag-rule); }
.ag-selection-rooms > p { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 4px 8px; font-size: var(--ag-type-caption); font-weight: 700; line-height: 16px; text-align: center; }
/* Up to six rooms share the frame, so their words are captions, on two lines when a word is long. */
:root body .ag-selection-rooms :slotted(.btn):not(#ag):not(#ag), :root body .ag-selection-rooms > .btn:not(#ag):not(#ag) { padding: 4px 8px !important; font-size: var(--ag-type-caption) !important; line-height: 16px; white-space: normal; }
:root body .ag-selection-rooms :slotted(.btn:disabled):not(#ag):not(#ag) { outline: 0; }
/* A room is as high as the longest word beside it. */
:root body .ag-selection-rooms :slotted(.btn):not(#ag):not(#ag), :root body .ag-selection-rooms > .btn:not(#ag):not(#ag) { height: auto !important; }
/* Beside cards the frame is too narrow for six rooms in a line: how many and letting go share the first, the acts the second. */
.mobile-mode .ag-selection-rooms { position: sticky; bottom: 0; z-index: 10; }
:root body .mobile-mode .ag-selection-rooms:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(12, minmax(0, 1fr)); }
.mobile-mode .ag-selection-rooms > p { order: -2; }
.mobile-mode .ag-selection-rooms > .btn:last-child { order: -1; }
:root body .mobile-mode .ag-selection-rooms > :is(p, .btn:last-child):not(#ag) { grid-column: span 6 !important; }
:root body .mobile-mode .ag-selection-rooms > :slotted(.btn):not(#ag) { grid-column: span 3 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(3):last-child) > :slotted(.btn):not(#ag) { grid-column: 1 / -1 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(4):last-child) > :slotted(.btn):not(#ag) { grid-column: span 6 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(5):last-child) > :slotted(.btn):not(#ag) { grid-column: span 4 !important; }
/* On a phone the acts stand in pairs. */
@media (max-width: 639px) {
  :root body .mobile-mode .ag-selection-rooms:not(:has(> :nth-child(3):last-child)) > :slotted(.btn):not(#ag):not(#ag) { grid-column: span 6 !important; }
}
</style>
