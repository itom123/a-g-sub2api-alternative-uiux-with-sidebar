<template>
  <!-- A note of two sentences: where they do not fit one line, each keeps lines of its own, evenly filled. -->
  <span v-for="sentence in sentences" :key="sentence" class="harness-sentence">{{ sentence }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string }>()
const sentences = computed(() => props.text.replace(/(。)\s*|(\.)\s+/g, '$1$2\n').split('\n').filter(Boolean))
</script>

<style scoped>
.harness-sentence { display: inline-block; max-width: 100%; text-wrap: balance; }
/* A line ends between two clauses, never inside a word; every clause of these notes fits the line of a 360px phone. */
@media (min-width: 360px) { :root:lang(zh) body .harness-sentence:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
