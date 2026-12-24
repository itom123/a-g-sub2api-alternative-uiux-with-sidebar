<template>
  <!-- A plan as a room, one to buy or one that is yours. The rooms beside it share its rows (CSS subgrid): names stand
       level, figures on one line, every limit and feature on the line of its neighbours, the buttons on one floor. Give
       every room of a row the same facts and features (a dash, or nothing), so the lines run through. -->
  <article class="plan-room" :style="{ gridRow: `span ${3 + facts.length + features.length}` }">
    <h3 :title="name"><span class="line-clamp-2">{{ name }}</span></h3>
    <div class="plan-room-figure"><slot /></div>
    <dl v-if="facts.length">
      <div v-for="fact in facts" :key="fact.key" :data-tone="fact.tone" :data-blank="fact.value === '—' ? '' : undefined"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
    </dl>
    <ul v-if="features.length">
      <li v-for="(feature, index) in features" :key="index" :aria-hidden="feature ? undefined : 'true'">{{ feature }}</li>
    </ul>
    <div class="plan-room-floor"><slot name="floor" /></div>
  </article>
</template>

<script setup lang="ts">
export interface PlanFact { key: string; label: string; value: string; tone?: 'warn' | 'crit' }
withDefaults(defineProps<{ name: string; facts?: PlanFact[]; features?: Array<string | undefined> }>(), { facts: () => [], features: () => [] })
</script>

<style scoped>
.plan-room { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: subgrid; min-width: 0; text-align: center; background: var(--ag-paper); }
.plan-room > :is(dl, ul) { display: contents; }
/* The shared rows stand 1px apart: the lines are drawn in those gaps, so every row keeps its module. */
.plan-room :is(.plan-room-figure, .plan-room-floor, dl > div, li) { position: relative; }
.plan-room :is(.plan-room-figure, .plan-room-floor, dl > div, li)::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
.plan-room > :is(.plan-room-figure, .plan-room-floor)::before { background: var(--ag-rule); }
:root body .plan-room > h3:not(#ag) { display: grid; align-items: center; min-width: 0; min-height: var(--ag-band); margin: 0; padding: 0 var(--ag-u); font-size: var(--ag-type-body); font-weight: 700; line-height: var(--ag-lead-body); }
.plan-room-figure { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: calc(var(--ag-u) * 1.5) var(--ag-u); container-type: inline-size; }
:root body .plan-room-figure :slotted(p):not(#ag) { max-width: 40ch; min-height: 16px; margin: 0; font-size: var(--ag-type-caption); line-height: 16px; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .plan-room-figure :slotted(p[data-note]):not(#ag) { margin-top: 8px; line-height: var(--ag-lead-caption); }
/* A long figure gives way before it breaks: `--ag-digits` is the longest one of the row, so all keep one size. */
:root body .plan-room-figure :slotted(strong):not(#ag) { font-size: clamp(var(--ag-type-body), 166cqi / var(--ag-digits, 1), var(--ag-type-figure)); font-weight: 700; line-height: 40px; font-variant-numeric: tabular-nums; white-space: nowrap; }
/* One pitch for limits and features, their words on the axis. */
.plan-room :is(dl > div, li) { display: flex; flex-wrap: wrap; place-content: center; align-items: center; gap: 0 8px; min-height: 40px; padding: 8px var(--ag-u); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .plan-room dt:not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .plan-room dd:not(#ag) { margin: 0; text-wrap: balance; font-weight: 700; font-variant-numeric: tabular-nums; }
:root body .plan-room [data-tone='warn'] dd:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .plan-room [data-tone='crit'] dd:not(#ag) { color: var(--ag-crit-ink) !important; }
.plan-room-floor { display: grid; place-items: center; min-height: var(--ag-band); }
/* The floor's button is the button of every floor: one weight, and pale words when it cannot be pressed. */
:root body .plan-room-floor :slotted(.btn):not(#ag) { justify-content: center; width: 100%; height: var(--ag-band); border: 0 !important; font-size: var(--ag-type-body); }
:root body .plan-room-floor :slotted(.btn:disabled):not(#ag) { opacity: 1 !important; }
/* Alone in its column a room has no neighbour to keep a line for. */
@media (max-width: 767px) {
  .plan-room { grid-row: auto !important; grid-template-rows: none; gap: 1px; }
  .plan-room :is(dl > [data-blank], li[aria-hidden]), .plan-room-figure > :slotted(p:empty) { display: none; }
}
</style>
