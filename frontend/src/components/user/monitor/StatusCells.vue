<template>
  <!-- One strip of equal cells, the oldest at the left. Every row of a page passes the same number of cells, so the cells
       of all rows stand in one grid. A state is said twice, by height and by colour: full is well, two thirds is a
       warning, a third is down, a line on the ground is no observation. -->
  <span ref="strip" class="status-cells" role="img" :aria-label="label" :style="{ '--status-cells': cells.length }" @pointerover="point" @pointerdown="slide" @pointermove="slide" @pointerleave="$event.pointerType !== 'touch' && hide()" @click="pick">
    <span class="status-cells-grid">
      <span v-for="(cell, index) in cells" :key="index" class="status-cell" :data-state="cell.state" :data-index="index" :data-active="active === index || chosen === index || undefined"><i /></span>
    </span>
    <Teleport v-if="active >= 0 && cells[active]?.lines.length" :to="floatingLayer()">
      <span ref="panel" class="ag-help-tooltip status-cell-panel" role="tooltip" :style="place">
        <span v-for="(line, index) in cells[active].lines" :key="index">{{ line }}</span>
      </span>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { getTooltipPosition } from '@/utils/floatingPanel'
import type { StatusCell } from './statusCells'

defineProps<{
  cells: StatusCell[]
  /** What the strip says in one sentence, for readers who do not see it. */
  label: string
  /** The cell a page speaks about somewhere else (a finger has no pointer to read it with). */
  chosen?: number
}>()
const emit = defineEmits<{ point: [index: number]; pick: [index: number] }>()

const strip = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const active = ref(-1)
const place = ref({ top: '0px', left: '0px' })

function point(event: PointerEvent) {
  const cell = (event.target as HTMLElement).closest<HTMLElement>('.status-cell')
  if (!cell) return
  active.value = Number(cell.dataset.index)
  emit('point', active.value)
}
function pick(event: MouseEvent) {
  const cell = (event.target as HTMLElement).closest<HTMLElement>('.status-cell')
  if (cell) emit('pick', Number(cell.dataset.index))
}
// A cell is narrower than a fingertip and lies under it: a finger slides along the strip, and what it chose stays to be
// read after it has gone (owner, 25 December 2026).
function slide(event: PointerEvent) {
  const cells = strip.value?.querySelectorAll('.status-cell')
  if (event.pointerType !== 'touch' || !cells?.length) return
  const at = [...cells].findIndex((cell) => cell.getBoundingClientRect().right >= event.clientX)
  active.value = at < 0 ? cells.length - 1 : at
  emit('point', active.value)
}
function hide() { active.value = -1 }
function outside(event: Event) { if (!(event.target instanceof Node && strip.value?.contains(event.target))) hide() }
function release() {
  window.removeEventListener('scroll', hide, true)
  document.removeEventListener('pointerdown', outside, true)
}
watch(active, async (index) => {
  release()
  if (index < 0) return
  window.addEventListener('scroll', hide, true)
  document.addEventListener('pointerdown', outside, true)
  await nextTick()
  const cell = strip.value?.querySelector<HTMLElement>(`[data-index="${index}"]`)
  if (!cell || !panel.value) return
  const { width, height } = panel.value.getBoundingClientRect()
  const { left, top } = getTooltipPosition(cell.getBoundingClientRect(), { width, height }, document.documentElement.clientWidth || window.innerWidth, window.innerHeight, 'top', 8, 16)
  place.value = { top: `${top}px`, left: `${left}px` }
})
onBeforeUnmount(release)
</script>

<style scoped>
/* 24px high, or as high as its row says (--status-height: a number that three divides); a missing one may keep that height
   (--status-none). */
/* Cells are whole pixels wide at every width of the page, so no cell is broader than its neighbour. What is left over
   stands in equal parts at both ends; a strip that has a line of its own reaches both walls (--status-align). */
:root body .status-cells:not(#ag) { container-type: inline-size; display: block; width: 100%; touch-action: pan-y; }
:root body .status-cells-grid:not(#ag) { --gap: 2px; display: grid; grid-template-columns: repeat(var(--status-cells), minmax(0, 1fr)); grid-template-columns: repeat(var(--status-cells), round(down, (100cqi - (var(--status-cells) - 1) * var(--gap)) / var(--status-cells), 1px)); justify-content: var(--status-align, center); column-gap: var(--gap); height: var(--status-height, 24px); }
:root body .status-cell:not(#ag) { display: flex; align-items: flex-end; height: var(--status-height, 24px); }
:root body .status-cell > i:not(#ag) { display: block; width: 100%; height: 100%; background: var(--ag-zone); }
:root body .status-cell[data-state='warn'] > i:not(#ag) { height: calc(var(--status-height, 24px) * 2 / 3); background: var(--ag-warn); }
:root body .status-cell:is([data-state='issue'], [data-state='bad']) > i:not(#ag) { height: calc(var(--status-height, 24px) / 3); background: var(--ag-crit); }
:root body .status-cell[data-state='seen'] > i:not(#ag) { background: transparent; border: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .status-cell[data-state='none'] > i:not(#ag) { height: var(--status-none, 1px); background: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent); }
:root body .status-cell[data-active]:not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: 1px; }
:root body .status-cell-panel:not(#ag) { position: fixed; z-index: 99999; display: grid; padding: var(--ag-space-03) var(--ag-space-04); pointer-events: none; font-variant-numeric: tabular-nums; white-space: nowrap; }
.status-cell-panel > span:first-child { font-weight: 600; }
</style>
