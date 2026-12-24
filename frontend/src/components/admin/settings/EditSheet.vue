<template>
  <!-- A matrix edited in place (records of a list use FieldBand): columns named once in the head, rows by their `th` at the
       left wall, every field its whole cell. On a narrow frame the row's name takes a line of its own over its cells, and
       each cell says its column (`data-label`). `narrow` is the count of cells abreast there. -->
  <div class="ag-sheet-frame">
    <table class="ag-sheet" :aria-label="label" :style="{ '--ag-sheet': columns.length, '--ag-sheet-narrow': narrow }">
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
.ag-sheet-frame { container-type: inline-size; min-width: 0; }
/* Among other rooms the sheet's outer walls are theirs; in a padded form it draws its own. */
:root body .ag-sheet:not(#ag) { display: grid; gap: 1px; width: 100%; padding: 1px; background: var(--ag-rule); }
:root body :is(.ag-form-bare, .ag-sections) > .ag-sheet-frame > .ag-sheet:not(#ag) { padding: 0; }
.ag-sheet :is(thead, tbody) { display: grid; gap: 1px; background: var(--ag-rule); }
.ag-sheet > tbody:empty { display: none; }
.ag-sheet :deep(tr) { display: grid; grid-template-columns: repeat(var(--ag-sheet), minmax(0, 1fr)); gap: 1px; background: var(--ag-rule); }
:root body .ag-sheet :deep(:is(th, td):not(#ag)) { position: relative; display: flex; flex-direction: column; align-items: stretch; justify-content: center; min-width: 0; min-height: var(--ag-band); padding: 0; border: 0 !important; background: var(--ag-paper); font-size: var(--ag-type-body); font-weight: 400; line-height: 20px; text-align: center; overflow-wrap: anywhere; }
:root body .ag-sheet thead th:not(#ag) { padding: 4px 8px; font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ag-sheet thead th:first-child:not(#ag) { padding-inline: 24px 8px; text-align: left; }
:root body .ag-sheet :deep(th[scope='row']:not(#ag)) { padding: 4px 8px 4px 24px; font-weight: 600; text-align: left; }
:root body .ag-sheet :deep(input.input:not(#ag)) { width: 100%; height: var(--ag-band); min-height: var(--ag-band); margin: 0; border: 0 !important; background: transparent !important; text-align: center; font-size: var(--ag-type-body); }
:root body .ag-sheet :deep(input.input:not(#ag)) { padding: 0 24px; font-variant-numeric: tabular-nums; }
:root body .ag-sheet :deep(input.input:focus-visible:not(#ag)) { outline: 2px solid var(--ag-ink); outline-offset: -4px; }
@container (max-width: 40rem) {
  .ag-sheet > thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .ag-sheet > tbody > :deep(tr) { grid-template-columns: repeat(var(--ag-sheet-narrow), minmax(0, 1fr)); }
  :root body .ag-sheet thead th:not(#ag) { overflow-wrap: normal; }
  .ag-sheet > thead > tr { gap: 0; }
  :root body .ag-sheet :deep(th[scope='row']:not(#ag)) { grid-column: 1 / -1; padding-inline: 16px; text-align: center; }
  .ag-sheet :deep(td[data-label])::before { content: attr(data-label); padding: 8px 4px 0; font-size: var(--ag-type-caption); line-height: 16px; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  :root body .ag-sheet :deep(input.input:not(#ag)) { height: var(--ag-control); min-height: var(--ag-control); padding-inline: 4px; }
}
/* Three figures abreast need 110px each: under that a cell is one line, name left and figure right. */
@container (max-width: 21rem) {
  .ag-sheet > tbody > :deep(tr) { grid-template-columns: minmax(0, 1fr); }
  .ag-sheet :deep(td[data-label]) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; }
  .ag-sheet :deep(td[data-label])::before { padding: 0 16px; text-align: left; }
}
</style>
