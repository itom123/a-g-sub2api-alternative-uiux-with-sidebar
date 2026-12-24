<template>
  <!-- Many yes-or-no choices as one plate of equal cells: the box at the left wall, its word beside it. The count of columns
       follows the longest word, and a shorter last row shares the width, so no row is left open. -->
  <div ref="grid" class="ag-check-grid" role="group" :aria-label="label" :style="{ gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))` }">
    <label v-for="(option, index) in options" :key="String(option.value)" :style="{ gridColumn: `span ${layout.spans[index]}` }" :title="option.title">
      <input v-model="model" type="checkbox" :value="option.value" />
      <span>{{ option.label }}</span>
    </label>
  </div>
</template>

<script setup lang="ts" generic="Value extends string | number">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { segmentLayout } from '@/utils/segmentedFit'

const props = defineProps<{
  label: string
  /** `title` is the technical name, for whoever compares it with the API. */
  options: Array<{ value: Value; label: string; title?: string }>
}>()
const model = defineModel<Value[]>({ required: true })

const grid = ref<HTMLElement | null>(null)
const { width } = useElementSize(grid)
const phone = computed(() => width.value > 0 && width.value < 480)
// A monospaced face: a Chinese character is one em (14px, 16px on a phone), a Latin one 0.6em.
const wordWidth = (word: string) => [...word].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? 1 : 0.6), 0) * (phone.value ? 16 : 14)
const layout = computed(() => {
  const count = props.options.length
  // Around the word stand the cell's margins, the box and the gap; on a phone they are tighter, so short words go in pairs.
  const widest = Math.max(0, ...props.options.map(option => wordWidth(option.label))) + (phone.value ? 44 : 64)
  // Four abreast at most: a fifth column turns a list into a crossword.
  return segmentLayout(count, Math.max(widest, (width.value || 896) / 4 - 1), width.value || 896)
    ?? { columns: count, spans: Array<number>(count).fill(1) }
})
</script>

<style scoped>
/* A row is as high as its words, also where the plate is limited and scrolls. */
.ag-check-grid { display: grid; grid-auto-rows: max-content; gap: 1px; min-width: 0; background: var(--ag-wall); }
:root body .ag-check-grid > label:not(#ag) { display: grid; grid-template-columns: var(--ag-icon-control) minmax(0, 1fr); align-items: center; gap: var(--ag-gap-icon); min-height: var(--ag-control); margin: 0; padding: var(--ag-space-03) var(--ag-pad-x) var(--ag-space-03) var(--ag-pad-room); background: var(--ag-paper); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); cursor: pointer; }
:root body .ag-check-grid > label:hover:not(#ag) { background: var(--ag-hover); }
.ag-check-grid > label > span { overflow-wrap: anywhere; }
@media (max-width: 767px) { :root body .ag-check-grid > label:not(#ag) { padding-inline-end: var(--ag-space-02); } }
</style>
