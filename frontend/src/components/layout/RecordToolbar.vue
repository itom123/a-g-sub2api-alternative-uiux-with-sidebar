<template>
  <!-- A list's controls as bands of the page's frame (DESIGN.md, Composition). First band: find on the left, make on the
       axis, tools on the right, the two outer rooms the same width. Second band: the filters, in equal rooms, however
       many there are. A control fills its room, so there is no box in a box and no gap to match. -->
  <div class="ag-record-toolbar">
    <div class="ag-tool-band" :data-primary="$slots.primary ? '' : undefined">
      <div class="ag-tool-room ag-record-search"><slot name="search" /></div>
      <div v-if="$slots.primary" class="ag-tool-room ag-record-primary"><slot name="primary" /></div>
      <div class="ag-tool-room ag-record-tools"><slot name="tools" /></div>
    </div>
    <div v-if="$slots.fields" class="ag-tool-room ag-record-filters"><slot name="fields" /></div>
  </div>
</template>
