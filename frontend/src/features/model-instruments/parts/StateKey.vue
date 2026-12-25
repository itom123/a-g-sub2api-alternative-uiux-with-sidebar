<template>
  <!-- One floor for all marks of the clocks: how the rings count at its left, every lamp of the lists on the axis, and at its
       right the time that is pointed at. Nothing moves when that time comes and goes. -->
  <footer class="ins-foot ins-state-key"><span>{{ copy.outerFirst }}</span>
    <span class="ins-key-lamps"><span v-for="lamp in lamps" :key="lamp.word"><i class="ins-lamp" :data-state="lamp.state" :data-hollow="lamp.hollow" aria-hidden="true" />{{ lamp.word }}</span></span>
    <span class="ins-key-time" aria-live="polite"><slot /></span></footer>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useCopy } from '../messages'

const copy = useCopy()
const lamps = computed(() => [
  { state: 'ok', word: copy.value.available }, { state: 'ok', hollow: true, word: copy.value.lastTime },
  { state: 'issue', word: copy.value.issues }, { state: 'none', word: copy.value.none },
])
</script>
