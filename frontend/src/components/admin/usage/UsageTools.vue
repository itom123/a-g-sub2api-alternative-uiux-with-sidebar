<template>
  <!-- What can be done with the view on screen, as free controls. The tools share the row; reload says itself with its mark
       alone, so it is the square at the right wall, as over every other list. -->
  <div class="ag-tool-room usage-tools" data-testid="usage-tools">
    <slot />
    <button type="button" class="btn btn-secondary usage-reload" data-ag-icon-only :disabled="busy" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="emit('refresh')">
      <Icon name="refresh" size="sm" :class="busy ? 'animate-spin' : ''" aria-hidden="true" />
    </button>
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
/* Equal shares for the tools, a square for the mark. */
:root body .usage-tools:not(#ag):not(#ag) { --tools: 1; grid-auto-flow: row; grid-template-columns: repeat(var(--tools), minmax(0, 1fr)) var(--ag-control); }
:root body .usage-tools:has(> :nth-child(3)):not(#ag):not(#ag) { --tools: 2; }
:root body .usage-tools:has(> :nth-child(4)):not(#ag):not(#ag) { --tools: 3; }
/* On a phone the last tool stands beside the square; the ones before it take a row, alone or as two halves. */
@media (max-width: 767px) {
  :root body .usage-tools:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr) calc(50% - var(--ag-control) - var(--ag-gap-set) * 3 / 2) var(--ag-control); }
  :root body .usage-tools > :slotted(:nth-last-child(2)):not(#ag) { grid-column: 1 / 3 !important; }
  :root body .usage-tools > :slotted(:nth-last-child(3)):not(#ag) { grid-column: 1 / -1 !important; }
  :root body .usage-tools > :slotted(:nth-last-child(3):nth-child(2)):not(#ag):not(#ag) { grid-column: 2 / -1 !important; }
}
</style>
