<template>
  <!-- Editable figures side by side: equal rooms with shared walls, each one a FieldRoom. A band that is one record of a
       list carries its number at the left wall and its remove button at the right, twins of one width. Records after the
       first are `headed`: the names above the first one count for all. A narrow band stands in pairs, every row full.
       Other lists take a line out with a cross; here the fields of a line have a cross of their own (clear), so the line has
       the bin. -->
  <div class="field-band" role="group" :aria-label="label" :data-headed="headed || undefined" :data-record="record || undefined" :data-stack="stack || undefined">
    <div class="field-band-rooms" :style="{ '--rooms': rooms, '--lines': lines }">
      <span v-if="record" class="field-band-end" :data-alert="alert ? '' : undefined" :title="alert || undefined">
        <span aria-hidden="true">{{ alert ? '▲' : index }}</span><span v-if="alert" class="sr-only">{{ alert }}</span>
      </span>
      <slot />
      <button v-if="record" type="button" class="field-band-end field-band-remove" :title="removeLabel" :aria-label="removeLabel" :data-testid="removeTestid" @click="emit('remove')">
        <Icon name="trash" size="sm" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{
  rooms: number
  /** Lines of rooms in one record; its number and its button stand beside all of them. */
  lines?: number
  label?: string
  /** The record's place in its list, from 1 (1.2: the second line of the first record). */
  index?: number | string
  headed?: boolean
  /** The rooms hold long names: a narrow band gives each one a line of its own. */
  stack?: boolean
  removeLabel?: string
  removeTestid?: string
  /** What is wrong with the record; its mark takes the number's place. */
  alert?: string
}>(), { lines: 1, label: undefined, index: undefined, removeLabel: undefined, removeTestid: undefined, alert: undefined })
const emit = defineEmits<{ remove: [] }>()
const record = computed(() => props.index != null)
</script>

<style scoped>
/* A grid, so that a band stretched to the foot of its dialog stretches its rooms too. */
:root body .field-band:not(#ag) { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; background: var(--ag-wall); }
.field-band-rooms { display: grid; grid-template-columns: repeat(var(--rooms), minmax(0, 1fr)); gap: var(--ag-gap-wall); }
.field-band[data-record] > .field-band-rooms { --end: calc(var(--field-end, var(--ag-band)) - 1px); grid-template-columns: var(--end) repeat(var(--rooms), minmax(0, 1fr)) var(--end); }
/* Each end is a square of one band, its wall included, so the walls stand under the dialog's own corners. On a page the
   form says how wide it is (--field-end), so that number and bin stand on the page's own lines. */
.field-band-end { display: grid; box-sizing: border-box; width: var(--field-end, var(--ag-band)); border-inline-end: 1px solid var(--ag-wall) !important; grid-column: 1; grid-row: 1 / span var(--lines); place-items: center; min-height: var(--ag-band); background: var(--ag-paper); font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
@container (min-width: 40rem) {
  /* The room at the wall starts its words on the line of everything else that stands there. */
  .field-band-rooms > :slotted(:first-child) { --field-start: var(--ag-pad-room); }
  .field-band:not([data-record]) > .field-band-rooms > :slotted(:last-child) { --field-stop: var(--ag-pad-room); }
}
:root body .field-band-remove:not(#ag) { grid-column: -2; margin-inline-start: -1px; border: 0 !important; border-inline-start: 1px solid var(--ag-wall) !important; }
.field-band-end[data-alert] { color: var(--ag-warn-ink); }
:root body .field-band-remove:hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .field-band-remove:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
@container (min-width: 40rem) {
  :root body .field-band[data-headed] :deep(.field-room-name):not(#ag) { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
  :root body .field-band[data-headed] :deep(.field-room :is(.input, .select-trigger)):not(#ag) { height: var(--ag-band); }
}
@container (max-width: 39.99rem) {
  .field-band-rooms { display: flex; flex-wrap: wrap; }
  .field-band-rooms > * { flex: 1 1 calc(50% - 1px); }
  .field-band-rooms > :slotted(*) { order: var(--turn, 0); }
  .field-band[data-stack] > .field-band-rooms > :slotted(*) { flex-basis: 100%; }
  /* The number and the bin stand side by side on the first line: the gap between them is their one wall. */
  :root body .field-band-end:not(#ag) { order: -1; width: auto; border: 0 !important; }
  :root body .field-band-remove:not(#ag) { margin: 0; border: 0 !important; }

}
</style>
