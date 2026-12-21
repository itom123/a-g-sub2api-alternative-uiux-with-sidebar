<template>
  <div class="ag-meter" :data-tone="tone" :data-size="size">
    <!-- One horizontal bar for every ops reading: the health score, the SLA and error gauges, the latency ladders and
         the system rows. The fill takes the state colour (good, warn, crit) or the neutral ink; ticks mark thresholds. -->
    <div
      class="ag-meter-track"
      :role="decorative ? undefined : 'meter'"
      :aria-hidden="decorative ? 'true' : undefined"
      :aria-label="decorative ? undefined : label"
      :aria-valuemin="decorative ? undefined : 0"
      :aria-valuemax="decorative ? undefined : 100"
      :aria-valuenow="decorative ? undefined : position"
      :aria-valuetext="decorative ? undefined : valueText"
    >
      <span class="ag-meter-fill" :style="{ width: `${position}%` }" />
      <!-- A tick over the fill takes the paper colour, so it stays visible on every state colour in both themes. -->
      <span
        v-for="tick in ticks"
        :key="`tick-${tick}`"
        class="ag-meter-tick"
        :data-over="clamp(tick) < position ? 'fill' : undefined"
        :style="{ left: `${clamp(tick)}%` }"
      />
    </div>
    <!-- Only the reading is coloured: the fill. Where each state begins is a tick on the track with its number under it,
         never a coloured range (owner, 5 December: first the tinted ranges inside the track read as part of the
         reading, then the coloured strip under it leaked colour past the reading, orange under the empty part). -->
    <div v-if="scale.length" class="ag-meter-scale" aria-hidden="true">
      <span
        v-for="mark in scale"
        :key="`mark-${mark.at}`"
        :data-edge="mark.at <= 0 ? 'start' : mark.at >= 100 ? 'end' : undefined"
        :style="{ left: `${clamp(mark.at)}%` }"
      >{{ mark.label }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

export type MeterTone = 'good' | 'warn' | 'crit' | 'neutral' | 'unknown'

const props = withDefaults(defineProps<{
  /** Where the fill ends, 0–100 along the track. */
  value: number
  tone?: MeterTone
  /** Threshold positions, 0–100 along the track. */
  ticks?: number[]
  /** Labels under the track: ends align to their edge, others centre on their position. */
  scale?: Array<{ at: number; label: string }>
  size?: 'sm' | 'md' | 'lg'
  label?: string
  valueText?: string
  /** A bar beside a printed value (ladder rows) is hidden from assistive technology. */
  decorative?: boolean
}>(), {
  tone: 'neutral',
  ticks: () => [],
  scale: () => [],
  size: 'md',
  label: undefined,
  valueText: undefined,
  decorative: false
})

// Positions are percentages of the track, kept to one decimal so the markup stays readable.
function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10
}

const position = computed(() => clamp(props.value))
</script>
