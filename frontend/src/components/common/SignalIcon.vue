<template>
  <svg
    class="ag-signal"
    :data-aspect="aspect"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    stroke-width="1"
    stroke-linecap="square"
    stroke-linejoin="miter"
    role="img"
    :aria-label="label"
  >
    <!-- Status as one pure form (owner, 6 December 2026: "simpler pure form logos to use green or red"; then "直角∟边缘
         有溢出，需修复"). Drawn on an 18-unit grid at its 18px size, so every edge sits on a whole pixel and every form
         shares one 12px box (3–15):
           running  — a solid square, the box itself;
           stopped  — the box as a 1px outline (centred on 3.5–14.5) struck through corner to corner; the stroke's
                      endpoints are pulled in by its square cap's overhang (0.707 at 45°), so the tips end inside the
                      outline instead of poking past the corners;
           caution  — a diamond with right angles like the square (a triangle's sharp apex makes its mitre shoot out),
                      its tips on the box's edges.
         The aspect's name is the accessible name. -->
    <title>{{ label }}</title>
    <rect v-if="aspect === 'go'" class="ag-signal-shape" x="3" y="3" width="12" height="12" stroke="none" shape-rendering="crispEdges" />
    <path v-else-if="aspect === 'caution'" class="ag-signal-shape" d="M9 3.707L14.293 9L9 14.293L3.707 9Z" />
    <template v-else>
      <rect class="ag-signal-shape" x="3.5" y="3.5" width="11" height="11" shape-rendering="crispEdges" />
      <path class="ag-signal-mark" d="M3.707 14.293L14.293 3.707" />
    </template>
  </svg>
</template>

<script setup lang="ts">
defineProps<{
  /** go: running (solid green square); stop: stopped (empty red square, struck through); caution: amber diamond. */
  aspect: 'go' | 'stop' | 'caution'
  label: string
}>()
</script>
