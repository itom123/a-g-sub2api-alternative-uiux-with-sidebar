<template>
  <svg
    class="ag-signal"
    :data-aspect="aspect"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="square"
    stroke-linejoin="miter"
    role="img"
    :aria-label="label"
  >
    <!-- Status as one pure form in the A.G. line (owner, 6 December 2026: no traffic-light heads; "simpler pure form logos
       to use green or red … fit other logo design logic"): the 24-unit grid, 1.5 strokes, square caps and mitre joins of
       iconPaths.ts. Running is a solid green square; stopped the same square empty in red with one diagonal stroke, so it
       reads without colour too; caution an amber triangle. The aspect's name is the accessible name. -->
    <title>{{ label }}</title>
    <path v-if="aspect === 'caution'" class="ag-signal-shape" d="M12 5L19.5 18.5H4.5Z" />
    <path v-else class="ag-signal-shape" d="M6.5 6.5H17.5V17.5H6.5Z" />
    <path v-if="aspect === 'stop'" class="ag-signal-mark" d="M6.5 17.5L17.5 6.5" />
  </svg>
</template>

<script setup lang="ts">
defineProps<{
  /** go: running (solid green square); stop: stopped (empty red square, struck through); caution: amber triangle. */
  aspect: 'go' | 'stop' | 'caution'
  label: string
}>()
</script>
