<template>
  <svg
    class="ag-mark"
    :data-phase="frame.phase"
    viewBox="0 0 512 512"
    :width="size"
    :height="size"
    role="img"
    :aria-label="label"
  >
    <!-- The AG mark, drawn from the logo's own paths (public/logo.svg), that glitches on the shared clock: bands of the
       glyphs slip sideways with teal and coral channel ghosts, one frame blinks inverted, and A and G turn into ASCII
       signs (~!@#$%^) before snapping back (owner, 6 December 2026). Ink square, paper glyphs; dark mode swaps them. -->
    <title>{{ label }}</title>
    <defs>
      <clipPath v-for="(band, index) in BANDS" :id="`${uid}-band-${index}`" :key="index">
        <rect x="0" :y="band.y" width="512" :height="band.h" />
      </clipPath>
    </defs>
    <rect class="ag-mark-ground" width="512" height="512" />
    <template v-if="frame.phase === 'ascii'">
      <text class="ag-mark-sign" x="161" y="262">{{ glitchSign(frame.tick, 0) }}</text>
      <text class="ag-mark-sign" x="371" y="262">{{ glitchSign(frame.tick, 1) }}</text>
      <rect class="ag-mark-scan" x="0" :y="160 + (frame.tick % 5) * 40" width="512" height="10" />
    </template>
    <template v-else-if="sliced">
      <g v-for="(_band, index) in BANDS" :key="index" :clip-path="`url(#${uid}-band-${index})`">
        <g :transform="`translate(${offsets[index]! - 14} 0)`" class="ag-mark-ghost ag-mark-ghost-a"><path :d="A" /><path :d="G" /></g>
        <g :transform="`translate(${offsets[index]! + 14} 0)`" class="ag-mark-ghost ag-mark-ghost-b"><path :d="A" /><path :d="G" /></g>
        <g :transform="`translate(${offsets[index]} 0)`" class="ag-mark-glyph"><path :d="A" /><path :d="G" /></g>
      </g>
    </template>
    <g v-else class="ag-mark-glyph"><path :d="A" /><path :d="G" /></g>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { glitchSign, useGlitchClock } from './glitchClock'

withDefaults(defineProps<{ size?: number | string; label?: string }>(), { size: 36, label: 'AG' })

// The logo's glyphs (public/logo.svg).
const A = 'M58 356L96 164H224L264 356H186L176 342H144L138 356Z'
const G = 'M288 164H454V223H349V297H396V274H375V239H454V356H288Z'
// Three bands across the glyphs (y 164–356), cut at uneven heights like a torn scanline.
const BANDS = [{ y: 0, h: 236 }, { y: 236, h: 54 }, { y: 290, h: 222 }]
const SLICE = [22, -34, 12]
const SLICE_BACK = [-16, 26, -8]

const uid = `ag-mark-${Math.random().toString(36).slice(2, 9)}`
const frame = useGlitchClock()
const sliced = computed(() => frame.value.phase === 'slice' || frame.value.phase === 'slice-back')
const offsets = computed(() => (frame.value.phase === 'slice-back' ? SLICE_BACK : SLICE))
</script>
