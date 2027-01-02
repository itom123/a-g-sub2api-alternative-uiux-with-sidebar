<template>
  <!-- The page before its results: the same rooms in the same places, so nothing jumps when they arrive. -->
  <div class="ins check check-waiting" role="status"><span class="sr-only">{{ copy.loading }}</span>
    <div aria-hidden="true">
      <div v-if="accounts" class="check-rooms-waiting"><span v-for="room in 4" :key="room"><i class="ag-waiting" /></span></div>
      <div class="check-title"><span /><h3>{{ copy.fingerprint }}</h3><span /></div>
      <div class="check-rows-waiting"><span v-for="row in accounts ? 4 : 9" :key="row"><i class="ag-waiting" /><i class="ag-waiting" /></span></div>
      <div class="check-read check-part" /><div class="check-twins check-part" data-waiting /><div class="check-figures check-part"><div v-for="room in 4" :key="room" /></div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useCopy } from './messages'

defineProps<{ accounts?: boolean }>()
const copy = useCopy()
</script>
