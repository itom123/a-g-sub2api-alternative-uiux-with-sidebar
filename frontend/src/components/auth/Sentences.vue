<template>
  <span v-for="line in lines" :key="line" class="ag-sentence">{{ line }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { sentences } from './sentences'

/** A notice on the axis: it breaks between its sentences, and each sentence is balanced on its own. Latin sentences keep
    the space between them: for the reader's voice, for a copy, and where two share a line. */
const props = defineProps<{ text: string }>()
const lines = computed(() => sentences(props.text).map((line) => (/[.!?]$/.test(line) ? `${line} ` : line)))
</script>

<style scoped>
.ag-sentence { display: block; text-wrap: balance; }
</style>
