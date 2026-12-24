<template>
  <!-- A list and its foot in one frame. Where the list is cards (below 1024px, or `cards`), each card is its own frame
       and this draws none, so no frame stands in a frame. -->
  <div class="ag-list-frame" :class="cards || narrow ? 'ag-frameless' : 'ag-rooms'" :data-compact="cards && !narrow || undefined" style="--ag-rooms: 1"><slot /></div>
</template>

<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'

defineProps<{ cards?: boolean }>()
const narrow = useMediaQuery('(max-width: 1023px)')
</script>

<style scoped>
/* Cards chosen by the list's own width: the two lines a frame would take stay open, so the width that chose the cards holds,
   and the cards reach over them to the edges of the controls above. */
.ag-list-frame[data-compact] { padding-inline: var(--ag-line); }
:root body .ag-list-frame[data-compact] :deep(.data-card-list):not(#ag):not(#ag) { margin-inline: calc(var(--ag-line) * -1); }
/* One list frame inside another keeps them once. */
.ag-list-frame .ag-list-frame[data-compact] { padding-inline: 0; }
/* Under free cards the way to more of them is free too: as far below as the cards stand apart, on their edges. */
:root body .ag-list-frame.ag-frameless > :slotted(.ag-floor):not(#ag) { padding: var(--ag-gap-group) 0 0; background: transparent; }
</style>
