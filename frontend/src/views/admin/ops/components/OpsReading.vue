<template>
  <!-- One reading and the line it must keep: its name, its figure, the bar, then how it stands. A reading with a list
       behind it is a door: its name is the button, and the whole room opens it. Rooms of one row share their lines, so
       names, figures, bars and notes stand level whatever their length. -->
  <div class="ops-reading" :data-tone="tone">
    <dt class="ops-reading-name">
      <button v-if="door" type="button" aria-haspopup="dialog" :title="hint" @click="emit('open')">{{ label }}<Icon name="chevronRight" size="xs" aria-hidden="true" /></button>
      <span v-else :title="hint">{{ label }}</span>
    </dt>
    <dd class="ops-reading-value" :data-testid="valueTestid"><GlitchValue :value="value" /></dd>
    <dd class="ops-reading-bar"><OpsMeter :value="share" :tone="tone" :ticks="ticks" :label="label" :value-text="[value, state, note].filter(Boolean).join(' · ')" :title="span" /></dd>
    <dd class="ops-reading-note">
      <span v-if="state" class="badge" :class="tone === 'crit' ? 'badge-danger' : 'badge-warning'" data-testid="ops-reading-state">{{ state }}</span>
      <span :data-testid="noteTestid">{{ words }}</span>
    </dd>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import Icon from '@/components/icons/Icon.vue'
import OpsMeter, { type MeterTone } from './OpsMeter.vue'

const props = withDefaults(defineProps<{
  label: string
  value: string
  /** Where the bar ends, 0–100 along its scale. */
  share: number
  tone: MeterTone
  ticks?: number[]
  /** The bar's two ends, on hover. */
  span?: string
  /** The state in a word, only when it needs someone. */
  state?: string
  note?: string
  /** One short thing the name does not say. */
  hint?: string
  door?: boolean
  valueTestid?: string
  noteTestid?: string
}>(), { ticks: () => [], span: undefined, state: undefined, note: '', hint: undefined, door: false, valueTestid: undefined, noteTestid: undefined })
const emit = defineEmits<{ open: [] }>()
/** "active 12 · idle 8": a second line begins with a name, never with a figure that lost its name. */
const words = computed(() => (props.note.includes(' · ') ? props.note.split(' · ').map((part) => part.replace(/ /g, '\u00a0')).join(' · ') : props.note))
</script>

<style scoped>
:root body .ops-reading:not(#ag) { position: relative; display: grid; grid-row: span 4; grid-template-columns: minmax(0, 1fr); grid-template-rows: subgrid; row-gap: var(--ag-space-03); justify-items: center; align-items: center; padding: var(--ag-space-06) var(--ag-space-05); text-align: center; }
:root body .ops-reading-name:not(#ag) { margin: 0; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* The button is 24px high on its line of 16, and its ::after makes the whole room the target. */
:root body .ops-reading-name > button:not(#ag) { position: static; min-width: var(--ag-size-xs); margin: calc(var(--ag-space-02) * -1) 0; padding: var(--ag-space-02) 0; border: 0 !important; background: transparent !important; font: inherit; color: inherit !important; }
/* The mark hangs beside the name; the name itself stays on the room's axis. */
.ops-reading-name svg { position: absolute; width: var(--ag-space-04); height: var(--ag-space-04); margin: var(--ag-space-01) 0 0 var(--ag-space-02); }
.ops-reading-name > button::after { content: ''; position: absolute; inset: 0; cursor: pointer; }
/* A room that opens a list answers the pointer with its surface; the keyboard's ring lies inside it. */
:root body .ops-reading:has(button:hover):not(#ag) { background: var(--ag-hover); }
:root body .ops-reading:has(button:focus-visible):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -2); }
:root body .ops-reading-name > button:focus-visible:not(#ag) { outline: 0; }
:root body .ops-reading-value:not(#ag) { margin: 0; font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); font-variant-numeric: tabular-nums; white-space: nowrap; }
:root body .ops-reading-bar:not(#ag) { width: 100%; max-width: 288px; margin: 0; }
:root body .ops-reading-note:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; align-self: start; gap: 0 var(--ag-space-03); min-height: var(--ag-lead-caption); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; word-break: keep-all; text-wrap: balance; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* On a phone a figure takes the size every figure in rooms has there (ag-composition.css §3). */
@media (max-width: 767px) { :root body .ops-reading-value:not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); } }
</style>
