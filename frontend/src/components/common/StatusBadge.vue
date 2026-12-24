<template>
  <!-- One mark and one word, the shared state grammar (ag-composition.css §10): the mark's shape says the state too, so
       colour never says it alone. -->
  <span class="badge" :class="variantClass">{{ label }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  status: string
  label: string
}>()

const variantClass = computed(() => {
  switch (props.status) {
    case 'active':
    case 'success':
      return 'badge-success'
    case 'warning':
      return 'badge-warning'
    case 'error':
    case 'danger':
      return 'badge-danger'
    default:
      return 'badge-gray'
  }
})
</script>
