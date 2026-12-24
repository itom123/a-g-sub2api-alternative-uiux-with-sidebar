<template>
  <!-- A plan as a room, one to buy or one that is yours. The rooms beside it share its rows (CSS subgrid): names stand
       level, figures on one line, every limit and feature on the line of its neighbours, the buttons on one floor. Give
       every room of a row the same facts and features (a dash, or nothing), so the lines run through. The rows of rooms
       themselves are PlanRows. -->
  <article class="plan-room" :style="{ gridRow: `span ${3 + facts.length + features.length}` }">
    <h3 :title="name"><span class="line-clamp-2">{{ name }}</span></h3>
    <div class="plan-room-figure"><slot /></div>
    <dl v-if="facts.length">
      <div v-for="fact in facts" :key="fact.key" :data-tone="fact.tone" :data-blank="fact.value === '—' ? '' : undefined"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
    </dl>
    <ul v-if="features.length">
      <li v-for="(feature, index) in features" :key="index" :aria-hidden="feature ? undefined : 'true'">{{ feature }}</li>
    </ul>
    <div class="ag-floor plan-room-floor"><slot name="floor" /></div>
  </article>
</template>

<script setup lang="ts">
export interface PlanFact { key: string; label: string; value: string; tone?: 'warn' | 'crit' }
withDefaults(defineProps<{ name: string; facts?: PlanFact[]; features?: Array<string | undefined> }>(), { facts: () => [], features: () => [] })
</script>

<style scoped>
.plan-room { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: subgrid; min-width: 0; text-align: center; background: var(--ag-paper); }
.plan-room > :is(dl, ul) { display: contents; }
/* The shared rows stand 1px apart: the lines are drawn in those gaps, so every row keeps its module. All walls inside a
   frame are soft. */
.plan-room :is(.plan-room-figure, .plan-room-floor, dl > div, li) { position: relative; }
.plan-room :is(.plan-room-figure, .plan-room-floor, dl > div, li)::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
/* A plan's name is a room's title; one of two lines breaks into even lines. */
:root body .plan-room > h3:not(#ag) { display: grid; align-items: center; min-width: 0; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-04) var(--ag-space-05); font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); text-wrap: balance; overflow-wrap: anywhere; }
.plan-room-figure { display: flex; flex-direction: column; align-items: center; gap: var(--ag-space-02); padding: var(--ag-space-06) var(--ag-space-05); container-type: inline-size; }
:root body .plan-room-figure :slotted(p):not(#ag) { max-width: 40ch; min-height: 16px; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; overflow-wrap: anywhere; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .plan-room-figure :slotted(p[data-note]):not(#ag) { margin-top: var(--ag-space-03); line-height: var(--ag-lead-caption); }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold, and a sentence has the reading size. */
@media (min-width: 768px) { :root body .plan-room > h3:not(#ag), :root body .plan-room-figure :slotted(p):not(#ag) { word-break: keep-all; } }
@media (max-width: 767px) { :root body .plan-room-figure :slotted(p[data-note]):not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* A long figure gives way before it breaks: `--ag-digits` is the longest one of the row, so all keep one size. */
:root body .plan-room-figure :slotted(strong):not(#ag) { font-size: clamp(var(--ag-type-body), 158cqi / var(--ag-digits, 1), var(--ag-type-figure)); font-weight: 600; line-height: var(--ag-lead-figure); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* One pitch and one size for limits and features, on a phone too, their words on the axis. */
.plan-room :is(dl > div, li) { display: flex; flex-wrap: wrap; place-content: center; align-items: center; gap: 0 var(--ag-space-03); min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-space-05); overflow-wrap: anywhere; }
:root body .plan-room :is(dl > div, li):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .plan-room dt:not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .plan-room dd:not(#ag) { margin: 0; text-wrap: balance; font-weight: 600; font-variant-numeric: tabular-nums; }
:root body .plan-room [data-tone='warn'] dd:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .plan-room [data-tone='crit'] dd:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The floor is a section's floor: its button is a button among rows of words, not one more row. A state in its place
   stands on the same middle line. */
.plan-room-floor { align-items: center; }
:root body .plan-room-floor :slotted(.badge):not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* Alone in its column a room has no neighbour to keep a line for. */
@media (max-width: 767px) {
  .plan-room { grid-row: auto !important; grid-template-rows: none; gap: 1px; }
  .plan-room :is(dl > [data-blank], li[aria-hidden]), .plan-room-figure > :slotted(p:empty) { display: none; }
  /* Nor a pointer that reads the rest of a long name. */
  :root body .plan-room > h3 > span:not(#ag) { display: block; overflow: visible; }
}
</style>
