<template>
  <!-- Choices as equal rooms: the box at the left wall, the name, and what tells it from the others at the right wall. -->
  <div class="ag-rooms choice-rooms" role="group" :aria-label="label" :data-odd="options.length > columns && options.length % columns === 1 || undefined" :data-scroll="scroll || undefined" :data-columns="columns" :style="{ '--ag-rooms': columns }">
    <label v-for="option in options" :key="option.value" class="choice-room" :title="option.title || option.label" :data-disabled="option.disabled || undefined">
      <input type="checkbox" :value="option.value" :checked="selected.includes(option.value)" :disabled="option.disabled" @change="emit('toggle', option.value)" />
      <PlatformIcon v-if="option.platform" :platform="option.platform" size="sm" aria-hidden="true" />
      <span class="choice-room-name">{{ option.label }}</span>
      <span v-if="option.note" class="choice-room-note">{{ option.note }}</span>
    </label>
  </div>
</template>

<script setup lang="ts" generic="Value extends string | number">
import { computed } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { GroupPlatform } from '@/types'
import { roomColumns } from './roomColumns'

const props = defineProps<{
  options: Array<{ value: Value; label: string; note?: string; title?: string; platform?: GroupPlatform; disabled?: boolean }>
  selected: Value[]
  label: string
  /** Column counts it may take, best first. */
  fit?: number[]
  /** A long list scrolls after six rows; the cut through the seventh says that there is more. */
  scroll?: boolean
}>()
const emit = defineEmits<{ toggle: [value: Value] }>()
// A name takes two lines at most, so that every room is one band tall; longer names ask for wider rooms.
const cells = (text: string) => text.replace(/[\u0100-\u{10ffff}]/gu, 'xx').length
const columns = computed(() => {
  const longest = Math.max(0, ...props.options.map(option => cells(option.label)))
  const fit = (props.fit ?? [3, 4, 2]).filter(count => count < 3 || longest <= (count === 3 ? 58 : 36))
  return roomColumns(props.options.length, fit.length ? fit : [2])
})
</script>

<style scoped>
.choice-room { display: flex; align-items: center; gap: var(--ag-gap-icon); min-width: 0; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); cursor: pointer; }
.choice-room > input { flex: none; }
.choice-room > svg { flex: none; width: 16px; }
.choice-room-name { flex: 1; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; min-width: 0; overflow: hidden; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.choice-room:has(input:checked) > .choice-room-name { font-weight: 600; }
.choice-room-note { flex: none; max-width: 70%; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: right; font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.choice-room[data-disabled] { cursor: not-allowed; }
.choice-room[data-disabled] > .choice-room-name { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent); }
.choice-room:not([data-disabled]):hover { background: var(--ag-hover); }
.choice-room:has(:focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
/* Two in a row stand on the two columns of the fields, 32px apart with the wall between. */
@media (min-width: 768px) {
  .choice-rooms[data-columns='2'] > :nth-child(odd):not(:last-child) { padding-inline-end: var(--ag-space-05); }
  .choice-rooms[data-columns='2'] > :nth-child(even) { padding-inline-start: var(--ag-space-05); }
}
.choice-rooms[data-odd] > :last-child { grid-column: 1 / -1; }
.choice-rooms[data-scroll] { max-height: calc(var(--ag-band) * 6.5 + 6px); overflow-y: auto; overscroll-behavior: contain; }
@media (max-width: 767px) { :root body .choice-rooms:not(#ag) { grid-template-columns: minmax(0, 1fr); } }
</style>
