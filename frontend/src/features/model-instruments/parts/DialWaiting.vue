<template>
  <!-- The dial before its prices: the same rings in the same height, so nothing jumps when they arrive. -->
  <div class="ag-rooms ins-dial-waiting" style="--ag-rooms: 1" role="status"><span class="sr-only">{{ label }}</span>
    <div class="ins-stage" aria-hidden="true"><div class="ins-dial"><svg class="ins-plot" viewBox="-376 -376 752 752"><circle v-for="r in [78, 110, 142, 174, 206]" :key="r" class="ins-dial-ring" :r="r" /><path class="ins-dial-ring" :d="spokes" /></svg></div></div>
  </div>
</template>
<script setup lang="ts">
import { ray } from '../dial'
defineProps<{ label: string }>()
const spokes = Array.from({ length: 24 }, (_, index) => ray(206, 214, index * 15 + 7.5)).join('')
</script>
