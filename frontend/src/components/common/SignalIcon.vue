<template>
  <!-- A railway signal head drawn in the A.G. line (owner, 6 December 2026: "tube-station professional indicator
       signaling system icons … without boxes or texts"). A square-cornered head on a post with two lamps: the lower lamp
       lights green for running, the upper lamp red for stopped (amber for caution). Only the lit lamp takes a colour;
       the head and the unlit lamp stay in ink. The aspect's name is the accessible name. -->
  <svg
    class="ag-signal"
    :data-aspect="aspect"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    role="img"
    :aria-label="label"
  >
    <title>{{ label }}</title>
    <path stroke-linecap="square" stroke-linejoin="miter" d="M6.75 1.75H17.25V16.25H6.75ZM12 16.25V21.25M8.5 21.25H15.5" />
    <circle class="ag-signal-lamp" :data-lit="aspect !== 'go' || undefined" cx="12" cy="5.6" r="2.85" />
    <circle class="ag-signal-lamp" :data-lit="aspect === 'go' || undefined" cx="12" cy="12.4" r="2.85" />
  </svg>
</template>

<script setup lang="ts">
defineProps<{
  /** go: running (lower lamp, green); stop: stopped (upper lamp, red); caution: needs attention (upper lamp, amber). */
  aspect: 'go' | 'stop' | 'caution'
  label: string
}>()
</script>
