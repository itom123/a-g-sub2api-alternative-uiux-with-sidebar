<template>
  <!-- Two charts with choices of their own: side by side while each has the width for its title card, else one above the
       other. The row measures itself, because the index beside the page takes some of the window. -->
  <div class="chart-twins"><div class="ag-rooms"><slot /></div></div>
</template>

<style scoped>
.chart-twins { container: chart-twins / inline-size; }
.chart-twins > .ag-rooms { --ag-rooms: 2; }
@container chart-twins (max-width: 55.99rem) {
  .chart-twins > .ag-rooms { --ag-rooms: 1; }
  /* No twin beside it now: a name without a choice is one plain band. */
  :root body .chart-twins :deep(.ag-plot-room > .ag-title-card:not(:has(> .ag-title-side > *)) > .ag-title-side:not(#ag):not(#ag)) { display: none; }
  :root body .chart-twins :deep(.ag-plot-room > .ag-title-card:not(:has(> .ag-title-side > *)) > h3:not(#ag):not(#ag)) { grid-column: 1 / -1; }
}
</style>
