<template>
  <!-- One room a condition. A room says its condition itself ("All models"), so it needs no label over it. Four stand to a
       row, on the frame's own quarter lines; two left over are halves. The way back keeps the room that is free and waits
       there, or takes a row of its own once there is something to take back. -->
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
:root body .usage-filters:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(4, minmax(0, 1fr)); background: var(--ag-rule); }
@media (min-width: 1024px) {
  :root body .usage-filters[data-count='6'] > :slotted(:nth-child(n + 5)):not(#ag):not(#ag), :root body .usage-filters[data-count='10'] > :slotted(:nth-child(n + 9)):not(#ag):not(#ag) { grid-column: span 2 !important; }
}
:root body .usage-filters > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1 !important; font-size: var(--ag-type-caption) !important; }
:root body .usage-filters[data-count='7'] > .usage-filters-rest:not(#ag):not(#ag):not(#ag) { grid-column: auto !important; }
:root body .usage-filters :deep(:is(.input, .select-trigger)):not(#ag):not(#ag) { font-size: var(--ag-type-caption) !important; }
/* A quarter is as wide as the side of a title card: the words keep the room's axis, the arrows the card's line. */
@media (min-width: 1152px), (min-width: 768px) and (max-width: 1023px) {
  :root body .usage-filters :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { padding-inline: 32px !important; }
  :root body .usage-filters :deep(.select-icon):not(#ag):not(#ag):not(#ag) { right: 12px; }
}
/* A condition that narrows the page stands out from those that let everything through. */
:root body .usage-filters :deep([data-set] :is(.select-value, .input)):not(#ag) { font-weight: 700; }
@media (max-width: 1023px) {
  :root body .usage-filters:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .usage-filters > :slotted(*):not(#ag):not(#ag) { grid-column: auto !important; }
}
/* Half a phone holds "All response models" to the letter; half a narrower one does not. */
@media (max-width: 767px) { :root body .usage-filters :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { padding-inline: 6px 26px !important; } }
@media (max-width: 374px) { :root body .usage-filters:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr); } }
</style>
