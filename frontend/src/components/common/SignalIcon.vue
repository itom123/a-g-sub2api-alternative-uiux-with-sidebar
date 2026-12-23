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
    <!-- A cut corner, slash or point identifies the state even without color. -->
    <title>{{ label }}</title>
    <path
      v-if="aspect === 'go'"
      class="ag-signal-shape"
      d="M3 3H12L15 6V15H3ZM5 9L8 12L13 7L12 6L8 10L6 8Z"
      fill-rule="evenodd"
    />
    <path
      v-else-if="aspect === 'caution'"
      class="ag-signal-shape"
      d="M9 2L16 9L9 16L2 9ZM9 6V9.5M9 12V12.2"
      stroke-width="1.4"
    />
    <g v-else stroke-width="1.4">
      <path class="ag-signal-shape" d="M3 6L6 3H12L15 6V12L12 15H6L3 12Z" />
      <!-- A square cap adds 0.7 units along the diagonal. It ends on the frame. -->
      <path class="ag-signal-mark" d="M5 13L13 5" />
    </g>
  </svg>
</template>

<script setup lang="ts">
defineProps<{
  aspect: 'go' | 'stop' | 'caution'
  label: string
}>()
</script>
