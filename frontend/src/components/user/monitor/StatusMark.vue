<template>
  <!-- The mark of a state: a square in the zone's colour, a triangle, a cross, an empty square. The same four stand in the
       cells (StatusCells.vue), in the key and beside every state word, so the colours are explained once. -->
  <span class="status-mark" :data-state="state" aria-hidden="true" />
</template>

<script setup lang="ts">
import type { StatusState } from './statusCells'

defineProps<{ state: StatusState }>()
</script>

<style scoped>
:root body .status-mark:not(#ag) { display: inline-block; flex: none; width: 8px; height: 8px; background: var(--ag-zone) !important; }
:root body .status-mark[data-state='none']:not(#ag) { background: transparent !important; outline: 1px solid currentColor; outline-offset: -1px; }
:root body .status-mark:is([data-state='warn'], [data-state='issue']):not(#ag) { width: 10px; background: var(--ag-warn) !important; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
:root body .status-mark[data-state='issue']:not(#ag) { background: var(--ag-crit) !important; }
:root body .status-mark[data-state='bad']:not(#ag) { width: 10px; height: 10px; background: var(--ag-crit) !important; clip-path: polygon(20% 0, 50% 30%, 80% 0, 100% 20%, 70% 50%, 100% 80%, 80% 100%, 50% 70%, 20% 100%, 0 80%, 30% 50%, 0 20%); }
</style>
