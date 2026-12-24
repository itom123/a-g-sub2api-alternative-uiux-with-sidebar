<template>
  <!-- What can be done with the view on screen, in equal rooms: reload it first, then its own tools. -->
  <div class="ag-tool-room usage-tools" data-testid="usage-tools">
    <button type="button" class="btn btn-secondary" :disabled="busy" :title="t('common.refresh')" @click="emit('refresh')">
      <Icon name="refresh" size="sm" :class="busy ? 'animate-spin' : ''" aria-hidden="true" />
      <span class="ag-tool-label">{{ t('common.refresh') }}</span>
    </button>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ busy?: boolean }>()
const emit = defineEmits<{ refresh: [] }>()
const { t } = useI18n()
</script>

<style scoped>
/* Three tools stand as a title card does: a quarter on either side of the half between them. */
@media (min-width: 768px) {
  :root body .usage-tools[data-card]:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); }
}
/* On a phone the tools stand in pairs. An odd last one takes the whole line; of a card's three it is the middle, which
   has the longest word. */
@media (max-width: 767px) {
  :root body .usage-tools:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); background: var(--ag-rule); }
  :root body .usage-tools:not([data-card]) > :slotted(:last-child:nth-child(odd)):not(#ag):not(#ag) { grid-column: 1 / -1 !important; }
  :root body .usage-tools[data-card] > :slotted(:nth-child(2)):not(#ag):not(#ag) { grid-row: 2; grid-column: 1 / -1 !important; }
}
</style>
