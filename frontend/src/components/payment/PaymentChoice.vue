<template>
  <!-- One of several equal rooms to choose from: a sum, a way to pay. The chosen one is bold under the zone's bar, like
       the chosen tab above it. -->
  <button type="button" class="pay-choice" :aria-pressed="pressed">
    <slot />
    <span v-if="$slots.note" class="pay-choice-note"><slot name="note" /></span>
  </button>
</template>

<script setup lang="ts">
defineProps<{ pressed: boolean }>()
</script>

<style scoped>
:root body .pay-choice:not(#ag) { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; min-height: calc(var(--ag-u) * 4); padding: 8px; border: 0 !important; background: var(--ag-paper) !important; color: var(--ag-ink) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; }
:root body .pay-choice[aria-pressed='true']:not(#ag) { font-weight: 700; }
:root body .pay-choice[aria-pressed='true']:not(#ag)::before { content: ''; position: absolute; inset: 0 0 auto; height: 4px; background: var(--ag-zone); }
:root body .pay-choice:is(:hover:not([aria-pressed='true']), :focus-visible):not(:disabled):not(#ag) { outline: 1px solid var(--ag-ink) !important; outline-offset: -5px; }
:root body .pay-choice:disabled:not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .pay-choice-note:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 8px; max-width: 100%; font-size: var(--ag-type-caption); font-weight: 400; line-height: 16px; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
</style>
