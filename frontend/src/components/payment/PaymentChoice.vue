<template>
  <!-- One of several equal rooms to choose from: a sum, a way to pay. A shared choice room (.ag-choice): the chosen one is
       bold under the zone's bar, like the chosen tab above it. -->
  <button type="button" class="ag-choice pay-choice" :aria-pressed="pressed">
    <span class="ag-choice-label"><slot /></span>
    <span v-if="$slots.note" class="ag-choice-detail pay-choice-note"><slot name="note" /></span>
  </button>
</template>

<script setup lang="ts">
defineProps<{ pressed: boolean }>()
</script>

<style scoped>
/* A choice of one line is 48 high, one with a second line 64, like the rows of a list; its figures are of one width. */
:root body .ag-rooms .pay-choice:not(#ag) { min-width: 0; color: var(--ag-ink) !important; font-variant-numeric: tabular-nums; }
:root body .ag-rooms .pay-choice:is(:has(> .pay-choice-note), :has(.pay-method-fee)):not(#ag) { min-height: var(--ag-row-list-tall); }
/* Three sums abreast on a phone: "到账 ¥42,000.00" keeps to one line. */
@media (max-width: 767px) { :root body .ag-rooms .pay-choice:has(> .pay-choice-note):not(#ag) { padding-inline: var(--ag-space-02); } }
:root body .ag-rooms .pay-choice:disabled:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
.pay-choice > .ag-choice-label { max-width: 100%; }
:root body .pay-choice-note:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-03); max-width: 100%; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
</style>
