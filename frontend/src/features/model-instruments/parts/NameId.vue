<template>
  <!-- The name as it is called. Where it takes two lines, its version stays in one piece; what is copied is the plain name. -->
  <span class="ins-name-id">{{ parts[0] }}<span v-if="parts[1]" class="ins-name-version">{{ parts[1] }}</span>{{ parts[2] }}</span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { aroundVersion } from '../instruments'

const props = defineProps<{ name: string }>()
const parts = computed(() => aroundVersion(props.name))
</script>
