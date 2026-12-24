<template>
  <div
    ref="panel"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="label ? undefined : titleId"
    :aria-label="label"
    :aria-busy="busy"
    :class="inFrame ? 'ag-otp-frame' : 'ag-otp-overlay fixed inset-0 overflow-y-auto overscroll-contain'"
    tabindex="-1"
    @keydown.esc.stop="cancel"
    @keydown.tab.stop="panel && keepTabInDialog($event, panel)"
  >
    <slot v-if="inFrame" :title-id="titleId" />
    <div v-else class="flex min-h-full items-center justify-center p-4">
      <div class="ag-modal-scrim fixed inset-0" @click="dismissOnBackdrop && !busy && emit('cancel')"></div>
      <slot :title-id="titleId" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { enterDialog, keepTabInDialog } from '@/utils/dialogFocus'
import { useModalScrollLock } from '@/composables/useModalScrollLock'

const props = defineProps<{
  busy: boolean
  dismissOnBackdrop?: boolean
  /** The dialog is the next step of the frame it stands in: no backdrop, nothing floats, the page keeps its scroll. */
  inFrame?: boolean
  /** The name when the title stands outside the dialog, in the frame's head. */
  label?: string
}>()
const emit = defineEmits<{ cancel: [] }>()
const panel = ref<HTMLElement | null>(null)
const titleId = useId()
let trigger: HTMLElement | null = null
useModalScrollLock(computed(() => !props.inFrame && panel.value !== null))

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

<style scoped>
/* A page frame paints everything laid in it; over the page the dialog brings only its scrim. */
:root body .ag-otp-overlay:not(#ag) { background: transparent; }
.ag-otp-frame { display: grid; min-width: 0; }
:root body .ag-otp-frame:focus-visible:not(#ag) { outline: 0 !important; }
</style>
