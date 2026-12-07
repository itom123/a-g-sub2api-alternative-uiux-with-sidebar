<template>
  <!-- A doughnut slice's key in its table row (ag-system.css §26): the slice's own fill, the first four in the series inks,
       later ones in ink with the theme's pattern (solid, hatched, dotted, gridded), so the table is the chart's key. -->
  <i class="ag-slice-key" :data-slice="slice" aria-hidden="true" data-series-key />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ index: number }>()
/** 0–3: the series inks; 4–7: ink with pattern index % 4, as utils/chartTheme.ts paints slices past four. */
const slice = computed(() => (props.index < 4 ? props.index : 4 + (props.index % 4)))
</script>
