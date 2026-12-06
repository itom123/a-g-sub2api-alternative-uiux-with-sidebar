<template>
  <span
    class="ag-spend-pulse"
    data-testid="spend-pulse"
    :data-speed="speed"
    :data-tone="tone"
    :style="seconds ? { '--ag-pulse-duration': `${seconds}s` } : undefined"
    role="img"
    :aria-label="label"
    :title="label"
  >
    <!-- A breathing dot for how fast money is going out right now (owner, 6 December 2026: "faster blinking should indicate
       a faster expense and halted or slower blinking … no concurrency"). It breathes every `seconds` in the state's
       colour and rests as a still grey dot when nothing is being called. Its meaning is its accessible name. -->
  </span>
</template>

<script setup lang="ts">
import type { PulseSpeed } from './runwayModel'

defineProps<{ speed: PulseSpeed; seconds: number | null; tone: 'good' | 'warn' | 'crit' | 'unknown'; label: string }>()
</script>
