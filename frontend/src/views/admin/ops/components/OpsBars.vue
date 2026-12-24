<template>
  <!-- Bars on one scale, each with its words above it: the name at the left wall, the figure at the right. Percentiles,
       platforms, error classes, parts of the score and accounts all read this way. -->
  <ul class="ops-bars" :data-fill="fill || undefined">
    <li v-for="row in rows" :key="row.key" :data-row="row.key" :data-tone="row.tone" :data-lines="row.marks || row.side ? 2 : undefined">
      <p class="ops-bars-line" :title="row.title">
        <button v-if="row.door" type="button" @click="emit('open', row.key)"><span>{{ row.label }}</span><Icon name="chevronRight" size="xs" aria-hidden="true" /></button>
        <strong v-else>{{ row.label }}</strong>
        <small v-if="row.side">{{ row.side }}</small>
        <span class="ops-bars-side">
          <span v-for="mark in row.marks ?? []" :key="mark.text" class="badge" :class="mark.tone === 'crit' ? 'badge-danger' : mark.tone === 'warn' ? 'badge-warning' : 'badge-gray'">{{ mark.text }}</span>
          <small v-if="row.text">{{ row.text }}</small>
        </span>
        <b :data-testid="row.testid">{{ row.value }}</b>
      </p>
      <OpsMeter :value="row.share" :tone="row.tone ?? 'neutral'" :ticks="row.ticks" :label="row.label" :value-text="row.valueText ?? row.value" />
    </li>
  </ul>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import OpsMeter, { type MeterTone } from './OpsMeter.vue'

export interface OpsBar {
  key: string
  label: string
  /** A quiet word beside the name: a weight, a group. */
  side?: string
  /** States that need someone, before the figure. */
  marks?: Array<{ tone?: 'warn' | 'crit'; text: string }>
  /** A quiet reading before the figure. */
  text?: string
  value: string
  /** 0–100 along the bar. */
  share: number
  tone?: MeterTone
  ticks?: number[]
  valueText?: string
  title?: string
  testid?: string
  /** The name opens something. */
  door?: boolean
}
defineProps<{
  rows: OpsBar[]
  /** As tall as what stands beside it: the rows share that height in equal parts. */
  fill?: boolean
}>()
const emit = defineEmits<{ open: [key: string] }>()
</script>

<style scoped>
/* Rows start at the top, so two lists side by side stand on the same lines however long each is. The air is a plot's: 8px
   under the title (a row's own), a room's at the sides and at the foot. */
.ops-bars { display: grid; align-content: start; margin: 0; padding: 0 var(--ag-pad-room) calc(var(--ag-pad-room) - var(--ag-space-03)); list-style: none; }
.ops-bars > li { display: grid; gap: var(--ag-space-02); min-width: 0; padding: var(--ag-space-03) 0; }
.ops-bars[data-fill] { flex: 1; grid-auto-rows: 1fr; align-content: stretch; }
.ops-bars[data-fill] > li { align-content: center; }
:root body .ops-bars-line:not(#ag) { display: flex; align-items: baseline; gap: var(--ag-space-03); min-width: 0; margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; }
:root body .ops-bars-line > :is(strong, button):not(#ag) { min-width: 0; padding: 0; overflow: hidden; border: 0 !important; background: transparent !important; font-size: inherit; font-weight: 600; line-height: inherit; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
:root body .ops-bars-line > button:not(#ag) { display: inline-flex; align-items: center; gap: var(--ag-space-02); overflow: visible; }
:root body .ops-bars-line > button > span:not(#ag) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
:root body .ops-bars-line > button:is(:hover, :focus-visible):not(#ag) { text-decoration: underline; text-underline-offset: 4px; }
.ops-bars-line svg { flex: none; width: var(--ag-icon-control); height: var(--ag-icon-control); }
:root body .ops-bars-line small:not(#ag) { flex: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* Where a row is too short for all it says, this part takes two lines before a name loses a letter. */
.ops-bars-side { display: flex; flex: 1 1000 auto; flex-wrap: wrap; align-items: baseline; justify-content: flex-end; gap: 0 var(--ag-space-04); min-width: min-content; }
/* A state is one word with its mark: it moves to the next line whole. */
:root body .ops-bars-side > .badge:not(#ag) { flex: none; max-width: 100%; white-space: nowrap; }
:root body .ops-bars-line > b:not(#ag) { margin-inline-start: var(--ag-space-02); font-weight: 600; white-space: nowrap; }
@media (max-width: 1151px) {
  /* A row that says more than a name and a figure says it on a line of its own. A long name gives way, the figure never. */
  :root body .ops-bars > [data-lines] > .ops-bars-line:not(#ag) { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0 var(--ag-space-03); }
  .ops-bars > [data-lines] > .ops-bars-line > :is(strong, button) { grid-area: 1 / 1; justify-self: start; max-width: 100%; }
  .ops-bars > [data-lines] > .ops-bars-line > small { grid-area: 1 / 2; }
  .ops-bars > [data-lines] > .ops-bars-line > b { grid-area: 1 / 3; }
  .ops-bars > [data-lines] .ops-bars-side { grid-area: 2 / 1 / auto / -1; justify-content: flex-start; }
}
</style>
