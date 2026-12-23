<template>
  <div class="ag-record-toolbar flex flex-wrap-reverse items-start justify-between gap-3">
    <div class="ag-record-filters flex min-w-0 flex-1 flex-wrap items-center gap-3">
      <slot name="fields" />
    </div>
    <div class="ag-table-actions ag-record-tools flex shrink-0 items-center justify-end gap-3">
      <slot name="tools" />
    </div>
  </div>
</template>
