<template>
  <div class="ag-page-loading" aria-live="polite">
    <LoadingSpinner />
    <div v-if="$slots.default" class="ag-page-loading-caption"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from './LoadingSpinner.vue'
</script>

<style scoped>
/* A page loading its own data shows the spinner in its own content area, never as a paper sheet over the sidebar and
   header (it used to be a fixed full-window sheet: owner, 6 December, the screen went white on every load). It appears only
   after 200 ms, so a quick load shows nothing at all, and then fades in. */
.ag-page-loading {
  position: relative;
  display: grid;
  place-items: center;
  min-height: min(60vh, 480px);
  margin: 0 !important;
  animation: ag-page-loading-in 150ms ease-out 200ms both;
}

@keyframes ag-page-loading-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .ag-page-loading { animation-duration: 1ms; }
}

.ag-page-loading-caption {
  position: absolute;
  top: calc(50% + 32px);
  left: 0;
  right: 0;
  padding: 0 24px;
  text-align: center;
}
</style>
