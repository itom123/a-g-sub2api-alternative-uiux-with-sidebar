<template>
  <!-- A pale square block the size of what is coming (contract: loading). Everything in AG_> is square, avatars too. -->
  <div :class="['ag-skeleton', customClass]" :style="style" aria-hidden="true"></div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  variant?: 'rect' | 'circle' | 'text'
  width?: string | number
  height?: string | number
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'rect',
  width: '100%'
})

const customClass = computed(() => props.class || '')

const style = computed(() => {
  const s: Record<string, string> = {}
  
  if (props.width) {
    s.width = typeof props.width === 'number' ? `${props.width}px` : props.width
  }
  
  if (props.height) {
    s.height = typeof props.height === 'number' ? `${props.height}px` : props.height
  } else if (props.variant === 'text') {
    s.height = '1em'
    s.marginTop = '0.25em'
    s.marginBottom = '0.25em'
  }
  
  return s
})
</script>

<style scoped>
.ag-skeleton { background: color-mix(in srgb, var(--ag-ink) 10%, transparent); animation: ag-skeleton 1.2s ease-in-out infinite alternate; }
@keyframes ag-skeleton { to { opacity: 0.4; } }
@media (prefers-reduced-motion: reduce) { .ag-skeleton { animation: none; } }
</style>
