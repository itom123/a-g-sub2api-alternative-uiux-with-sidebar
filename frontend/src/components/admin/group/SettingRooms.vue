<template>
  <!-- Settings side by side, each one a room: name at its left wall, control at its right. No row is left with a hole. Two in a
       row stand on the two columns of the fields over them, 32px apart with the wall between. -->
  <div class="ag-rooms setting-rooms"><slot /></div>
</template>

<style scoped>
.setting-rooms { --ag-rooms: 2; }
.setting-rooms > :only-child, .setting-rooms > :last-child:nth-child(odd) { grid-column: 1 / -1; }
:root body .setting-rooms > :deep(.ag-setting):not(#ag) { min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); }
@media (min-width: 768px) {
  :root body .setting-rooms > :deep(.ag-setting:nth-child(odd):not(:last-child, .group-wide)):not(#ag) { padding-inline-end: var(--ag-space-05); }
  :root body .setting-rooms > :deep(.ag-setting:nth-child(even):not(.group-wide)):not(#ag) { padding-inline-start: var(--ag-space-05); }
}
:root body .setting-rooms > :deep(.ag-setting) > .input-hint[data-keep]:not(#ag) { margin: 0; padding-bottom: var(--ag-space-03); }
@media (max-width: 767px) { .setting-rooms { grid-template-columns: minmax(0, 1fr); } }
</style>
