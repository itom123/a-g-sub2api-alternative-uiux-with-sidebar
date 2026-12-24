<template>
  <!-- A part of a form that is on or off: its name on the axis, its switch in the right quarter, its rooms only while it is
       on. What it does is said in the title's place while the switch is in use. -->
  <section class="ag-section switch-section" :aria-labelledby="titleId" :data-on="enabled || undefined">
    <header class="ag-title-card">
      <div class="ag-title-side"><slot name="left" /></div>
      <h3 :id="titleId">{{ title }}</h3>
      <div class="ag-title-side">
        <Toggle v-bind="$attrs" compact :model-value="enabled" :aria-label="switchLabel || title" :aria-describedby="hint ? hintId : undefined" @update:model-value="enabled = $event" />
      </div>
      <p v-if="hint" :id="hintId" class="input-hint">{{ hint }}</p>
    </header>
    <div v-if="enabled && $slots.default" class="ag-form" :class="{ 'ag-form-bare': bare }"><slot /></div>
    <div v-if="enabled && $slots.foot" class="ag-floor"><slot name="foot" /></div>
  </section>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import Toggle from '@/components/common/Toggle.vue'

// Attributes (id, data-testid, disabled) belong to the switch.
defineOptions({ inheritAttrs: false })
defineProps<{ title: string; hint?: string; switchLabel?: string; bare?: boolean }>()
const enabled = defineModel<boolean>({ required: true })
const titleId = useId()
const hintId = useId()
</script>

<style scoped>
:root body .switch-section > .ag-title-card > .input-hint:not(#ag)[class] { text-align: center; text-wrap: balance; }
/* While the switch is in use, what it does takes the title's place in the middle room and covers nothing (owner, 6 December: "模型白名单 is blocking
   texts"); the same as every title card (ag-overlays.css §7). */
@media (min-width: 768px) {
  :root body .switch-section > .ag-title-card > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { top: 0; right: calc(var(--ag-quarter) + 1px); left: calc(var(--ag-quarter) + 1px); display: grid; align-content: center; box-sizing: border-box; min-height: 100%; padding: 0 var(--ag-space-05); outline: 0; background: var(--ag-paper) !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; line-height: var(--ag-lead-caption); }
  :root body .switch-section > .ag-title-card:not(:has(> .ag-title-side:last-of-type:hover, > .ag-title-side:last-of-type :focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { opacity: 0; }
}
/* Phones open it as a line of its own under the band (ag-overlays.css §7): the whole width, on paper. */
@media (max-width: 767px) { :root body .switch-section > .ag-title-card:is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag)[class] { grid-column: 1 / -1; padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper) !important; } }
</style>
