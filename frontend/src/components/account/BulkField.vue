<template>
  <!-- One field of many accounts: ticked, its value is written to all of them; unticked, each keeps its own and the control rests. A switch stands
       on the line of its name (`row`). -->
  <div class="bulk-field" :data-row="row || undefined">
    <div class="bulk-name">
      <BulkCheck v-model="on" :name="name" :label="label" :controls="body || `bulk-edit-${name}`" />
      <span v-if="note && on" class="bulk-count">{{ note }}</span>
    </div>
    <slot name="before" />
    <div :id="body" class="bulk-value" :inert="!on" :role="row ? 'group' : undefined" :aria-labelledby="row ? `bulk-edit-${name}-label` : undefined"><slot /></div>
    <slot name="hint"><p v-if="hint" class="input-hint">{{ hint }}</p></slot>
  </div>
</template>

<script setup lang="ts">
import BulkCheck from './BulkCheck.vue'

defineProps<{
  /** `bulk-edit-${name}` is the control, `…-enabled` its tick, `…-label` its name. */
  name: string
  label: string
  hint?: string
  /** What the choice amounts to, at the end of the label's line while it counts. */
  note?: string
  /** The id of the wrapper, where the control itself carries none. */
  body?: string
  row?: boolean
}>()
const on = defineModel<boolean>({ required: true })
</script>

<style scoped>
.bulk-field { min-width: 0; }
.bulk-name { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-width: 0; }
/* The whole line answers for the tick, as a label over a field does everywhere. */
:root body .bulk-name:not(#ag), :root body .bulk-name > .input-label:not(#ag) { flex: 1 1 auto; }
.bulk-count { margin-bottom: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-body); }
.bulk-field[data-row] { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-control); }
:root body .bulk-field[data-row] .input-label:not(#ag):not(#ag) { margin: 0; }
/* At rest every control is equally pale; an input that is also disabled does not fade twice. */
.bulk-value[inert] { opacity: 0.4; }
:root body .bulk-value[inert] :deep(:is(.input, .select-trigger, .ag-switch, input):disabled:not(#ag):not(#ag)) { opacity: 1 !important; border-color: var(--ag-rule) !important; color: var(--ag-ink) !important; }
</style>
