<template>
  <!-- Twin hats, one on A and one on g; the tips fall outwards, so the mark keeps its axis (owner, 24 December 2026).
       They lie over the mark. Its paths stay as the owner's master has them. -->
  <g class="ag-hats" aria-hidden="true">
    <g v-for="hat in HATS" :key="hat.x" :transform="`translate(${hat.x} ${hat.y}) scale(${hat.flip} 1)`">
      <polygon class="ag-hat-cap" points="-26,-6 -10,-42 22,-42 38,-22 30,-22 27,-6" />
      <rect class="ag-hat-trim" x="-34" y="-8" width="68" height="14" />
      <rect class="ag-hat-trim" x="30" y="-24" width="16" height="16" />
    </g>
  </g>
</template>

<script setup lang="ts">
// The middle of each letter's top edge, in the mark's own units.
const HATS = [{ x: 51, y: 4, flip: -1 }, { x: 147, y: 4, flip: 1 }]
</script>

<style scoped>
.ag-hat-cap { fill: var(--ag-zone-money); stroke: currentColor; stroke-width: 4; }
.ag-hat-trim { fill: var(--ag-paper); stroke: currentColor; stroke-width: 4; }
</style>
