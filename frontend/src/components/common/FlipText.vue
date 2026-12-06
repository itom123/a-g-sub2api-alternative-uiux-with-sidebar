<template>
  <!-- A figure that changes in place like a split-flap board (owner, 6 December 2026: refreshes change the digits, never
       the whole page). Only the characters that changed flip: the old top half falls, the new bottom half lands. The
       first render, a hidden tab and reduced motion show the value at once. The flaps are drawn from data attributes,
       so the element's text is always exactly the value (for screen readers, copying and tests). -->
  <span class="ag-flip" :data-flipping="flipping || undefined"><span
      v-for="cell in cells"
      :key="cell.key"
      class="ag-flip-cell"
      :data-flip="cell.from !== null || undefined"
      :style="cell.from !== null ? { '--ag-flip-delay': `${cell.delay}ms` } : undefined"
    ><span class="ag-flip-face">{{ cell.char }}</span><template v-if="cell.from !== null"><span class="ag-flip-half ag-flip-top" :data-char="cell.char" aria-hidden="true" /><span class="ag-flip-half ag-flip-bottom" :data-char="cell.from" aria-hidden="true" /><span class="ag-flip-half ag-flip-fall" :data-char="cell.from" aria-hidden="true" /><span class="ag-flip-half ag-flip-land" :data-char="cell.char" aria-hidden="true" /></template></span></span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { flipCells, FLIP_DURATION_MS, FLIP_STAGGER_MS, type FlipCell } from './flipText'

const props = defineProps<{ value: string | number | null | undefined }>()

const text = computed(() => (props.value == null ? '' : String(props.value)))
const cells = ref<FlipCell[]>(flipCells('', text.value, false))
const flipping = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function motionAllowed(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  if (typeof document !== 'undefined' && document.hidden) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

watch(text, (next, previous) => {
  if (timer) clearTimeout(timer)
  cells.value = flipCells(previous, next, motionAllowed())
  const changed = cells.value.filter((cell) => cell.from !== null).length
  flipping.value = changed > 0
  if (!changed) return
  // Settle to plain characters once the last flap has landed.
  timer = setTimeout(() => {
    cells.value = flipCells(next, next, false)
    flipping.value = false
  }, FLIP_DURATION_MS + (changed - 1) * FLIP_STAGGER_MS + 40)
})

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})
</script>
