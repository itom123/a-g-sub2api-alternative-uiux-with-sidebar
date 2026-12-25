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
/* A band of the list's frame (ag-composition.css gives it 8px around and 32px acts, 40 under a finger). */
.ag-selection-rooms { flex: none; border-top: 1px solid var(--ag-wall) !important; }
.ag-selection-rooms > p { display: flex; align-items: center; justify-content: center; margin: 0; font-weight: 600; text-align: center; }
:root body .ag-selection-rooms > p:not(#ag):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* Up to six rooms share the frame, so their words are captions, on two lines when a word is long; a room is as high as the
   longest word beside it. */
:root body .ag-selection-rooms :slotted(.btn):not(#ag):not(#ag), :root body .ag-selection-rooms > .btn:not(#ag):not(#ag) { height: auto !important; padding: var(--ag-space-02) var(--ag-space-03) !important; font-size: var(--ag-type-caption) !important; line-height: var(--ag-lead-caption); white-space: normal; }
:root body .ag-selection-rooms :slotted(.btn:disabled):not(#ag):not(#ag) { outline: 0; }
/* Beside cards the frame is too narrow for six rooms in a line: how many and letting go share the first, the acts the second.
   It stays at the foot of the window on its own paper with its soft line over it, so the cards pass under it, not through its
   gaps; no frame stands round it there, so its rooms end on the edges of the cards. */
.mobile-mode .ag-selection-rooms { position: sticky; bottom: var(--ag-dock, 0px); z-index: 10; background: var(--ag-paper) !important; }
:root body .mobile-mode .ag-selection-rooms:not(#ag):not(#ag):not(#ag) { padding-inline: 0; }
:root body .mobile-mode .ag-selection-rooms:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(12, minmax(0, 1fr)); }
.mobile-mode .ag-selection-rooms > p { order: -2; }
.mobile-mode .ag-selection-rooms > .btn:last-child { order: -1; }
:root body .mobile-mode .ag-selection-rooms > :is(p, .btn:last-child):not(#ag) { grid-column: span 6 !important; }
:root body .mobile-mode .ag-selection-rooms > :slotted(.btn):not(#ag) { grid-column: span 3 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(3):last-child) > :slotted(.btn):not(#ag) { grid-column: 1 / -1 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(4):last-child) > :slotted(.btn):not(#ag) { grid-column: span 6 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(5):last-child) > :slotted(.btn):not(#ag) { grid-column: span 4 !important; }
/* Five acts are three and two, six are twice three, so that no corner stays empty. */
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(7):last-child) > :slotted(.btn):not(#ag):not(#ag) { grid-column: span 4 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(7):last-child) > :slotted(.btn:nth-child(n + 5)):not(#ag):not(#ag) { grid-column: span 6 !important; }
:root body .mobile-mode .ag-selection-rooms:has(> :nth-child(8):last-child) > :slotted(.btn):not(#ag):not(#ag) { grid-column: span 4 !important; }
/* On a phone the acts stand in pairs; one left over takes the whole line. */
@media (max-width: 639px) {
  :root body .mobile-mode .ag-selection-rooms:not(:has(> :nth-child(3):last-child)) > :slotted(.btn):not(#ag):not(#ag):not(#ag) { grid-column: span 6 !important; }
  :root body .mobile-mode .ag-selection-rooms > :slotted(.btn:nth-child(even):nth-last-child(2)):not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1 !important; }
}
</style>
