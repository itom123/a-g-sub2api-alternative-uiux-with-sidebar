<template>
  <!-- The patch bay before its data: the switches, the heads and the wires where they will stand. -->
  <div class="ins ins-patch" role="status"><span class="sr-only">{{ label }}</span>
    <div class="ag-rooms ins-switches" style="--ag-rooms: 3; --phone-rooms: 3" aria-hidden="true"><div v-for="room in 3" :key="room" class="ins-switch-waiting"><span class="ag-waiting" /><span class="ag-waiting" /><span class="ag-waiting" /></div></div>
    <div aria-hidden="true"><div class="ins-head" data-alone><span class="ag-waiting" style="--ag-wait: 12%" /></div>
      <div class="ins-bay ins-bay-waiting"><div v-for="row in 12" :key="row"><span class="ag-waiting" /><i class="ins-jack" /><b /><i class="ins-jack" /><span class="ag-waiting" /></div></div>
    </div>
  </div>
</template>
<script setup lang="ts">
defineProps<{ label: string }>()
</script>
