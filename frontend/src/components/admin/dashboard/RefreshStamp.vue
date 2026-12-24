<template>
  <!-- Reload, and when what is on screen was read: one field, the whole of it the button. The ring stands 16px in and the
       words 8px after it, as on the refresh select (ag-composition.css §1, .account-refresh). -->
  <label class="account-refresh ag-refresh-stamp">
    <RefreshButton v-bind="$attrs" />
    <span class="ag-refresh-stamp-words"><slot /></span>
  </label>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'

defineOptions({ inheritAttrs: false })
</script>

<style scoped>
.ag-refresh-stamp { cursor: pointer; }
.ag-refresh-stamp-words { display: flex; flex: 1; align-items: center; min-width: 0; height: var(--ag-control); padding: 0 var(--ag-pad-x) 0 var(--ag-space-08); overflow: hidden; border: var(--ag-line) solid var(--ag-rule); background: var(--ag-paper); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ag-refresh-stamp:has(> .ag-refresh:not(:disabled)):hover > .ag-refresh-stamp-words { background: var(--ag-hover); }
.ag-refresh-stamp:has(:focus-visible) > .ag-refresh-stamp-words { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: 2px; }
:root body .ag-refresh-stamp > .ag-refresh:focus-visible:not(#ag) { outline: 0; }
</style>
