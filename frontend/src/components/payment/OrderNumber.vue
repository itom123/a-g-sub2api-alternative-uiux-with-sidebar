<template><span><template v-for="(part, index) in parts" :key="index"><wbr v-if="index" />{{ part }}</template></span></template>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import { computed } from 'vue'

/** An order's number. Where it does not fit it breaks after its prefix ("sub2_") or its date, never in the middle of one. */
const props = defineProps<{ value: string }>()
const parts = computed(() => breakAfter(props.value, '_').flatMap((part, index) => index && /^\d{8}./.test(part) ? [part.slice(0, 8), part.slice(8)] : [part]))
</script>
