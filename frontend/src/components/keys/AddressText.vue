<template>
  <!-- An address that has to take two lines breaks after its own signs, never inside a word. The text stays the exact
       address: a break opportunity adds nothing to it. --><template v-for="(part, index) in parts" :key="index">{{ part }}<wbr /></template>
</template>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import { computed } from 'vue'

const props = defineProps<{ value: string }>()
const parts = computed(() => breakAfter(props.value, '/?&=_.-'))
</script>
