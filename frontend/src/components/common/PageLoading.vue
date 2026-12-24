<template>
  <div class="ag-page-loading" aria-live="polite">
    <LoadingSpinner size="3xl" />
    <div v-if="$slots.default" class="ag-page-loading-caption"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from './LoadingSpinner.vue'
</script>

<style scoped>
/* A page loading its own data shows the spinner in its own content area, never as a paper sheet over the sidebar and
   header (it used to be a fixed full-window sheet: owner, 6 December, the screen went white on every load). It appears only
   after 240ms (motion moderate-02), so a quick load shows nothing at all, and then fades in. */
.ag-page-loading {
  position: relative;
  display: grid;
  place-items: center;
  min-height: min(60vh, 480px);
  animation: ag-page-loading-in var(--ag-slow-01) var(--ag-ease-in) var(--ag-moderate-02) both;
}

@keyframes ag-page-loading-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .ag-page-loading { animation-duration: 1ms; animation-delay: 240ms; }
}

.ag-page-loading-caption {
  position: absolute;
  top: calc(50% + var(--ag-space-07));
  left: 0;
  right: 0;
  padding: 0 var(--ag-space-06);
  text-align: center;
}
</style>
