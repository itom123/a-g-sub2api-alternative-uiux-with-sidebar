<template>
  <!-- The clocks before their data: as many rooms, rings and rows, in the same height. -->
  <div class="ins ins-clocks" role="status"><span class="sr-only">{{ label }}</span>
    <div class="ag-rooms" data-stack style="--ag-rooms: 3" aria-hidden="true">
      <section v-for="room in 3" :key="room" class="ins-plate-room">
        <div class="ins-head" data-alone><span class="ag-waiting" style="--ag-wait: 40%" /></div>
        <div class="ins-plate"><svg class="ins-plot" viewBox="-180 -180 360 360"><circle v-for="r in [61, 79, 97, 115, 133]" :key="r" class="ins-dial-ring" :r="r" /><path class="ins-dial-ring" :d="teeth" /></svg></div>
        <ol class="ins-credits"><li v-for="row in 6" :key="row" class="ins-waiting-row"><span class="ag-waiting" style="--ag-wait: 48%" /><span class="ag-waiting" style="--ag-wait: 14%" /></li></ol>
      </section>
    </div>
    <footer class="ins-foot" aria-hidden="true"><span class="ag-waiting" style="--ag-wait: 40%" /></footer>
  </div>
</template>
<script setup lang="ts">
import { ray } from '../dial'
defineProps<{ label: string }>()
const teeth = Array.from({ length: 24 }, (_, index) => ray(148, index % 6 ? 152 : 156, index * 15)).join('')
</script>
