<template>
  <Teleport :to="floatingLayer()">
    <!-- Notifications as terminal lines (owner, 6 December 2026: notifications redesigned with the login, "cooler"): one
       dark strip in both themes with an ASCII tag in the state's colour — [ok], [x], [!], [i] — the message, a close
       control and a 2px timer line. A strip glitches in (a sideways tear that settles) and folds away. -->
    <div class="toast-region ag-toast-region pointer-events-none fixed right-4 top-4 z-[9999]" aria-live="polite" aria-atomic="true">
      <TransitionGroup tag="div" class="ag-toast-stack" enter-active-class="ag-toast-enter" leave-active-class="ag-toast-leave">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          :data-type="toast.type"
          class="ag-toast pointer-events-auto"
          :role="toast.type === 'error' ? 'alert' : 'status'"
        >
          <span class="ag-toast-tag" aria-hidden="true">{{ TAGS[toast.type] ?? TAGS.info }}</span>
          <div class="ag-toast-body">
            <p v-if="toast.title" class="ag-toast-title">{{ toast.title }}</p>
            <p class="ag-toast-message">{{ toast.message }}</p>
          </div>
          <button type="button" class="ag-toast-close" :aria-label="translate?.('common.closeNotification') ?? 'Close notification'" @click="removeToast(toast.id)">
            <Icon name="x" size="sm" aria-hidden="true" />
          </button>
          <span v-if="toast.duration" class="ag-toast-timer" :style="{ animationDuration: `${toast.duration}ms` }" aria-hidden="true" />
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, getCurrentInstance } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'

const translate = getCurrentInstance()?.appContext.config.globalProperties.$t
const appStore = useAppStore()
const toasts = computed(() => appStore.toasts)
const TAGS: Record<string, string> = { success: '[ok]', error: '[x]', warning: '[!]', info: '[i]' }

const removeToast = (id: string) => {
  appStore.hideToast(id)
}
</script>
