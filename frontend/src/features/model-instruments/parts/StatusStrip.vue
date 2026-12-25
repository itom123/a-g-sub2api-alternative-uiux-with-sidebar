<template>
  <!-- The level meter of the pack (J15), one lamp for each part of the range. A state is said twice: a full lamp answers,
       a red one with a cut had errors, a line on the ground had no request. -->
  <span class="ins-strip" role="img" :aria-label="label" :style="{ '--cells': cells.length }" @pointerover="over" @pointerleave="emit('point', -1, null)">
    <i v-for="(cell, index) in cells" :key="index" :data-state="cell.state" :data-index="index" :data-on="index === marked || undefined" :style="{ '--i': index }" />
  </span>
</template>
<script setup lang="ts">
import type { StripCell } from '../status'

defineProps<{ cells: StripCell[]; label: string; marked?: number }>()
const emit = defineEmits<{ point: [index: number, at: DOMRect | null] }>()
function over(event: PointerEvent) {
  const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')
  if (cell) emit('point', Number(cell.dataset.index), cell.getBoundingClientRect())
}
</script>
