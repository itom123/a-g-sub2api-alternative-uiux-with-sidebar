<template>
  <!-- The list's controls, then the list and its foot in one frame, as tall as the list needs, up to the window. -->
  <div class="table-page-layout ag-set" :class="{ 'mobile-mode': isMobile || cards }">
    <!-- Both toolbars fit themselves onto one line where they can (useToolbarFit, owner 6 December). -->
    <div v-if="$slots.actions" ref="actionsSection" class="layout-section-fixed ag-controls" data-ag-toolbar>
      <slot name="actions" />
    </div>
    <div v-if="$slots.filters" ref="filtersSection" class="layout-section-fixed ag-controls" data-ag-toolbar>
      <slot name="filters" />
    </div>
    <div class="ag-list" :class="{ 'ag-frameless': isMobile || cards }">
      <div class="layout-section-scrollable table-scroll-container">
        <slot name="table" />
      </div>
      <div v-if="$slots.pagination" class="layout-section-fixed ag-list-foot">
        <slot name="pagination" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useToolbarFit } from '@/composables/useToolbarFit'

defineProps<{ cards?: boolean }>()

const actionsSection = ref<HTMLElement | null>(null)
const filtersSection = ref<HTMLElement | null>(null)
useToolbarFit([actionsSection, filtersSection])

const isMobile = useMediaQuery('(max-width: 1023px)')
</script>

<style scoped>
.table-page-layout { max-width: 100%; }
/* The frame stops at the window and the list scrolls inside it, between its controls and its foot. A column, not a grid: a
   grid limited only by max-height keeps its rows at their full height, and the last rows and the pages are cut away. */
:root body .table-page-layout.ag-set:not(.mobile-mode):not(#ag) {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - var(--ag-header-height, 64px) - 2 * var(--ag-page-inset, 32px) - var(--ag-above-list, 0px));
  overflow: hidden;
}
/* On a short window the frame keeps room for some rows and the page scrolls. 480px still fits a list under its page's
   tabs on a small laptop (1280 by 700 leaves 507). */
@media (max-height: 720px) {
  :root body .table-page-layout.ag-set:not(.mobile-mode):not(#ag) { max-height: max(480px, calc(100dvh - var(--ag-header-height, 64px) - 2 * var(--ag-page-inset, 32px) - var(--ag-above-list, 0px))); }
}
.table-page-layout:not(.mobile-mode) > .layout-section-fixed { flex: none; }
.layout-section-fixed { min-width: 0; }
.ag-list { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.table-page-layout:not(.mobile-mode) .ag-list-foot:not(:empty) { border-top: 1px solid var(--ag-wall) !important; }
.layout-section-scrollable { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.table-page-layout:not(.mobile-mode) .table-scroll-container { overflow: hidden; }
.table-scroll-container :deep(.table-wrapper) { flex: 1 1 auto; min-height: 0; overflow: auto; }
</style>
