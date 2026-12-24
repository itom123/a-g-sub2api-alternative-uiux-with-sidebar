<template>
  <!-- Settings side by side, each one a room: name at its left wall, control at its right. No row is left with a hole. -->
  <div class="ag-rooms setting-rooms"><slot /></div>
</template>

<style scoped>
.setting-rooms { --ag-rooms: 2; }
.setting-rooms > :only-child, .setting-rooms > :last-child:nth-child(odd) { grid-column: 1 / -1; }
:root body .setting-rooms > :deep(.ag-setting):not(#ag) { min-height: var(--ag-band); padding: 4px calc(var(--ag-u) * 1.5); }
:root body .setting-rooms > :deep(.ag-setting) > .input-hint[data-keep]:not(#ag) { margin: 0; padding-bottom: 8px; }
@media (max-width: 767px) { .setting-rooms { grid-template-columns: minmax(0, 1fr); } :root body .setting-rooms > :deep(.ag-setting):not(#ag) { padding-inline: var(--ag-u); } }
</style>
