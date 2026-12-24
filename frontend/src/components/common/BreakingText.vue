<template><template v-for="(part, index) in parts" :key="index"><wbr v-if="index" />{{ part }}</template></template>

<script setup lang="ts">
import { computed } from 'vue'

/** An address, a host or a path. Where it has to turn, it turns after an @, a dot, a slash or a colon before it breaks a word. */
const props = defineProps<{ text: string }>()
// An answer may lack the text its type promises: that is no text, not a page that stops.
const parts = computed(() => (props.text ?? '').match(/[^@./:]*[@./:]|[^@./:]+$/g) ?? [props.text ?? ''])
</script>

<style scoped>
/* A cell of a table keeps to one line and shortens; the mark would turn it even there. */
.table-wrapper wbr { display: none; }
</style>
