<template>
  <!-- On a phone the maker steps back: the rows are one maker's models anyway, and the version is what tells them apart. -->
  <span class="check-name"><span v-if="maker" class="check-maker">{{ maker }}</span>{{ name.slice(maker.length) }}</span>
</template>
<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ name: string }>()
const maker = computed(() => props.name.startsWith('claude-') ? 'claude-' : '')
</script>
