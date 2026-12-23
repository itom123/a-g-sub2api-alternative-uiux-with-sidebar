<template>
  <div class="ag-stat-area">
    <div class="ag-stat-grid grid grid-cols-2"><slot /></div>
  </div>
</template>

<style scoped>
/* Use the available width after the sidebar and page insets. Keep the
   columns of consecutive stat grids on the same vertical rules. */
.ag-stat-area {
  container: stat-area / inline-size;
  min-width: 0;
}
.ag-stat-grid :deep(.card) {
  container-type: inline-size;
  min-width: 0;
}
.ag-stat-grid :deep(.ag-gv) {
  font-size: clamp(var(--ag-type-caption), 155cqi / var(--ag-digits, 1), 1em);
}
@container stat-area (min-width: 54rem) {
  .ag-stat-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container stat-area (max-width: 28rem) {
  .ag-stat-grid:has([data-long-reading]) { grid-template-columns: minmax(0, 1fr); }
}
@container stat-area (max-width: 16rem) {
  .ag-stat-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
