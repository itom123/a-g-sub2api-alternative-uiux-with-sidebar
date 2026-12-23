<template>
  <div
    ref="panel"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="titleId"
    :aria-busy="busy"
    class="fixed inset-0 overflow-y-auto overscroll-contain"
    tabindex="-1"
    @keydown.esc.stop="cancel"
    @keydown.tab.stop="panel && keepTabInDialog($event, panel)"
  >
    <div class="flex min-h-full items-center justify-center p-4">
      <div class="fixed inset-0 bg-black/50 transition-opacity" @click="dismissOnBackdrop && !busy && emit('cancel')"></div>
      <slot :title-id="titleId" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { enterDialog, keepTabInDialog } from '@/utils/dialogFocus'
import { useModalScrollLock } from '@/composables/useModalScrollLock'

const props = defineProps<{ busy: boolean; dismissOnBackdrop?: boolean }>()
const emit = defineEmits<{ cancel: [] }>()
const panel = ref<HTMLElement | null>(null)
const titleId = useId()
let trigger: HTMLElement | null = null
useModalScrollLock(computed(() => panel.value !== null))

function cancel(event: KeyboardEvent) {
  if (event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  if (!props.busy) emit('cancel')
}

onMounted(() => {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  if (panel.value) enterDialog(panel.value)
})

// All inputs are disabled while the request is in flight.
watch(() => props.busy, busy => {
  if (busy) panel.value?.focus({ preventScroll: true })
  else nextTick(() => {
    if (panel.value && document.activeElement === panel.value) {
      panel.value.querySelector<HTMLElement>('input:not(:disabled):not([tabindex="-1"])')?.focus()
    }
  })
})

onBeforeUnmount(() => {
  if (trigger?.isConnected && panel.value?.contains(document.activeElement)) {
    trigger.focus({ preventScroll: true })
  }
})
</script>
