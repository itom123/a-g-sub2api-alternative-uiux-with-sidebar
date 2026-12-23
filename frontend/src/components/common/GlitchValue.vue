<template>
  <!-- A live figure that changes with the AG glitch (owner, 6 December 2026: "instead of mechanic train station flipping
       board effect … use glitch effect and ASCII view in the stead … the key is smoothness"; the flip also nudged the text
       up and down). The new value takes its place in the layout at once and stays there: the first layer is always the
       real value, so the box, the baseline and the text never move. Over it, for about a quarter of a second, a second
       layer — clipped to the value's own box and drawn from data attributes, so it is never part of the text — slips the
       old value sideways, scrambles the changed characters into ~!@#$%^ signs and resolves. Nothing moves vertically.
       The first render, a hidden tab and reduced motion show the value at once. -->
  <span
    class="ag-gv"
    :data-frame="frame?.kind"
    :data-long-reading="text.length > 13 || undefined"
    :style="{ '--ag-digits': text.length + 1 }"
  ><span class="ag-gv-value">{{ text }}</span><span
      v-if="frame"
      class="ag-gv-noise"
      aria-hidden="true"
    ><span class="ag-gv-run"><span v-for="(cell, index) in frame.cells" :key="index" :data-c="cell.char" :data-noise="cell.noise || undefined" /></span></span></span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { glitchFrames, type GlitchFrame } from './glitchValue'

const props = defineProps<{ value: string | number | null | undefined }>()

const text = computed(() => (props.value == null ? '' : String(props.value)))
const frame = ref<GlitchFrame | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let seed = 0

function motionAllowed(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  if (typeof document !== 'undefined' && document.hidden) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function play(frames: GlitchFrame[], index = 0) {
  frame.value = frames[index] ?? null
  if (!frame.value) return
  timer = setTimeout(() => play(frames, index + 1), frame.value.ms)
}

watch(text, (next, previous) => {
  if (timer) clearTimeout(timer)
  frame.value = null
  if (!motionAllowed()) return
  play(glitchFrames(previous, next, seed++))
})

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})
</script>
