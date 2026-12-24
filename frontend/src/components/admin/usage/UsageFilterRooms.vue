<template>
  <!-- One field a condition. A field says its condition itself ("All models"), so it needs no label over it. Four stand to
       a row; two left over are halves. The way back keeps the place that is free and waits there, or stands on the axis in a
       row of its own once there is something to take back. -->
  <div class="ag-tool-room ag-record-filters usage-filters" :data-count="count">
    <slot />
    <button v-if="active > 0 || count % 2" type="button" class="btn btn-secondary usage-filters-rest" :disabled="active === 0" @click="emit('reset')">{{ t('common.reset') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ count: number; active: number }>()
const emit = defineEmits<{ reset: [] }>()
const { t } = useI18n()
</script>

<style scoped>
/* The outer two of four stand on the edges of the title card's fields above them. */
:root body .usage-filters:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: 25% minmax(0, 1fr) minmax(0, 1fr) 25%; }
@media (min-width: 1024px) {
  :root body .usage-filters[data-count='6'] > :slotted(:nth-child(n + 5)):not(#ag):not(#ag), :root body .usage-filters[data-count='10'] > :slotted(:nth-child(n + 9)):not(#ag):not(#ag) { grid-column: span 2 !important; }
}
:root body .usage-filters > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1 !important; justify-self: center; width: 25% !important; }
:root body .usage-filters[data-count='7'] > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { grid-column: auto !important; width: 100% !important; }
/* A search field keeps its words clear of its mark. */
:root body .usage-filters :deep(.admin-search-field .input):not(#ag):not(#ag) { padding-inline-start: var(--ag-space-08); }
/* A condition that narrows the page stands out from those that let everything through. */
:root body .usage-filters :deep([data-set] :is(.select-value, .input)):not(#ag) { font-weight: 600; }
/* In pairs: on a tablet, and beside the open index where the words are English ("All response models" needs 160px). */
@media (max-width: 1023px) {
  :root body .usage-filters:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .usage-filters > :slotted(*):not(#ag):not(#ag) { grid-column: auto !important; }
  :root body .usage-filters > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1 !important; width: calc(50% - var(--ag-gap-set) / 2) !important; }
}
@media (min-width: 1024px) and (max-width: 1279px) {
  :root:not(:lang(zh)) body .usage-filters:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root:not(:lang(zh)) body .usage-filters > :slotted(*):not(#ag):not(#ag):not(#ag) { grid-column: auto !important; }
  :root:not(:lang(zh)) body .usage-filters > .usage-filters-rest:not(#ag):not(#ag):not(#ag):not(#ag) { width: calc(50% - var(--ag-gap-set) / 2) !important; }
  :root:not(:lang(zh)) body .usage-filters[data-count='7'] > .usage-filters-rest:not(#ag):not(#ag):not(#ag):not(#ag) { width: 100% !important; }
}
@media (max-width: 767px) { :root body .usage-filters > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { width: 100% !important; } }
/* One under the other where half a phone does not hold the words. */
@media (max-width: 639px) { :root:not(:lang(zh)) body .usage-filters:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 374px) { :root body .usage-filters:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr); } }
</style>
