<script setup lang="ts">
/**
 * Route-change progress: a 2px ink line running along the top edge while a navigation takes longer than the
 * anti-flicker delay (useNavigationLoading, 100 ms), e.g. while a page's code chunk downloads.
 *
 * It used to be PageLoading, a full-screen paper sheet over everything at z-index 9999, fading out over 0.3 s: the page
 * went white on every slower navigation (owner, 6 December: "整个页面……造成了用户界面的暂时致盲（变白然后恢复）").
 * The page stays visible now; only the line says something is loading.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { pageWaiting } from '@/composables/usePageStage'
import { useNavigationLoadingState } from '@/composables/useNavigationLoading'

const { t } = useI18n()
const { isLoading } = useNavigationLoadingState()

const isVisible = computed(() => isLoading.value || pageWaiting.value)
</script>

<template>
  <Transition name="progress-fade">
    <div v-show="isVisible" class="navigation-progress" aria-live="polite">
      <div class="navigation-progress-bar" role="status" :aria-label="t('common.loading')">
        <span class="navigation-progress-run" aria-hidden="true" />
        <span class="sr-only">{{ t('common.loading') }}</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.navigation-progress {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: 9999;
  height: 2px;
  overflow: hidden;
  pointer-events: none;
}

.navigation-progress-bar {
  position: relative;
  width: 100%;
  height: 100%;
}

/* An indeterminate run: a third of the width travelling left to right. */
.navigation-progress-run {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 33%;
  background: var(--ag-ink, currentColor);
  animation: navigation-progress-run 1.4s ease-in-out infinite; /* Carbon, indeterminate progress bar */
}

@keyframes navigation-progress-run {
  from { transform: translateX(-100%); }
  to { transform: translateX(310%); }
}

@media (prefers-reduced-motion: reduce) {
  .navigation-progress-run { width: 100%; animation: none; }
}

.progress-fade-enter-active {
  transition: opacity var(--ag-moderate-01) var(--ag-ease);
}

.progress-fade-leave-active {
  transition: opacity var(--ag-moderate-01) var(--ag-ease);
}

.progress-fade-enter-from,
.progress-fade-leave-to {
  opacity: 0;
}
</style>
