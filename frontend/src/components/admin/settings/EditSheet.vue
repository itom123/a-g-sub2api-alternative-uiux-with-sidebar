<template>
  <!-- A matrix edited in place (records of a list use FieldBand): columns named once in the head, rows by their `th` at the
       left wall, every field its whole cell. On a narrow frame the row's name takes a line of its own over its cells, and
       each cell says its column (`data-label`). `narrow` is the count of cells abreast there. -->
  <div class="ag-edit-frame">
    <table class="ag-edit-sheet" :aria-label="label" :style="{ '--ag-edit-columns': columns.length, '--ag-edit-narrow': narrow }">
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.name" scope="col">{{ column.name }}</th>
        </tr>
      </thead>
      <tbody><slot /></tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label: string
  columns: Array<{ name: string }>
  narrow: number
}>()
</script>

<style scoped>
.ag-edit-frame { container-type: inline-size; min-width: 0; }
/* Among other rooms the sheet's outer walls are theirs; in a padded form it draws its own. */
:root body .ag-edit-sheet:not(#ag) { display: grid; gap: 1px; width: 100%; padding: 1px; background: var(--ag-wall); }
:root body :is(.ag-form-bare, .ag-sections) > .ag-edit-frame > .ag-edit-sheet:not(#ag) { padding: 0; }
.ag-edit-sheet :is(thead, tbody) { display: grid; gap: 1px; background: var(--ag-wall); }
.ag-edit-sheet > tbody:empty { display: none; }
.ag-edit-sheet :deep(tr) { display: grid; grid-template-columns: repeat(var(--ag-edit-columns), minmax(0, 1fr)); gap: 1px; background: var(--ag-wall); }
:root body .ag-edit-sheet :deep(:is(th, td):not(#ag)) { position: relative; display: flex; flex-direction: column; align-items: stretch; justify-content: center; min-width: 0; min-height: var(--ag-band); padding: 0; border: 0 !important; background: var(--ag-paper); font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); text-align: start; overflow-wrap: anywhere; }
/* A table's head; every name stands over the beginning of its values, 16px in, the first on the frame's padding line. */
:root body .ag-edit-sheet thead th:not(#ag) { padding: var(--ag-space-02) var(--ag-pad-x); background: var(--ag-paper-2); font-weight: 600; }
:root body .ag-edit-sheet thead th:first-child:not(#ag) { padding-inline-start: var(--ag-pad-room); }
:root body .ag-edit-sheet :deep(th[scope='row']:not(#ag)) { padding: var(--ag-space-02) var(--ag-space-03) var(--ag-space-02) var(--ag-pad-room); font-weight: 600; }
:root body .ag-edit-sheet :deep(input.input:not(#ag)) { width: 100%; height: var(--ag-band); min-height: var(--ag-band); margin: 0; padding: 0 var(--ag-pad-x); border: 0 !important; font-size: var(--ag-type-reading); font-variant-numeric: tabular-nums; }
/* The cell is the field: the ring lies inside it. */
:root body .ag-edit-sheet :deep(input.input:focus-visible:not(#ag):not(#ag)) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
@container (max-width: 40rem) {
  .ag-edit-sheet > thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .ag-edit-sheet > tbody > :deep(tr) { grid-template-columns: repeat(var(--ag-edit-narrow), minmax(0, 1fr)); }
  :root body .ag-edit-sheet thead th:not(#ag) { overflow-wrap: normal; }
  .ag-edit-sheet > thead > tr { gap: 0; }
  /* The record's name is the head of its cells. */
  :root body .ag-edit-sheet :deep(th[scope='row']:not(#ag)) { grid-column: 1 / -1; min-height: var(--ag-control); padding-inline: var(--ag-pad-x); background: var(--ag-paper-2); }
  .ag-edit-sheet :deep(td[data-label])::before { content: attr(data-label); padding: var(--ag-space-03) 0 0 var(--ag-edit-side); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  /* Three abreast on a phone leave 8px beside a word; the first keeps the frame's line. */
  .ag-edit-sheet :deep(td) { --ag-edit-side: var(--ag-space-03); }
  .ag-edit-sheet :deep(th + td) { --ag-edit-side: var(--ag-pad-x); }
  :root body .ag-edit-sheet :deep(input.input:not(#ag)) { height: var(--ag-control); min-height: var(--ag-control); padding-inline: var(--ag-edit-side) 0; }
}
/* Three figures abreast need 110px each: under that a cell is one line, name left and figure right. */
@container (max-width: 21rem) {
  .ag-edit-sheet > tbody > :deep(tr) { grid-template-columns: minmax(0, 1fr); }
  .ag-edit-sheet :deep(td[data-label]) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; }
  .ag-edit-sheet :deep(td) { --ag-edit-side: var(--ag-pad-x); }
  .ag-edit-sheet :deep(td[data-label])::before { padding: 0 var(--ag-pad-x); }
}
</style>
