<template>
  <ConfirmDialog
    :show="true"
    :title="request.title"
    :message="request.message"
    :subject="request.subject"
    :danger="request.danger"
    :confirm-text="request.confirmText"
    :cancel-text="request.cancelText"
    :confirm-disabled="incomplete"
    :show-close-button="!request.input"
    :hide-cancel="request.input?.readOnly"
    @confirm="submit"
    @cancel="request.finish(null)"
  >
    <div v-if="request.input">
      <label class="input-label" :for="fieldId">{{ request.input.label }}</label>
      <input
        :id="fieldId"
        v-model="value"
        :type="request.input.type"
        :autocomplete="request.input.type === 'password' ? 'current-password' : 'off'"
        :required="request.input.required"
        :readonly="request.input.readOnly"
        class="input"
        @focus="request.input.readOnly && ($event.target as HTMLInputElement).select()"
        @keydown.enter.stop.prevent="!$event.isComposing && submit()"
      />
    </div>
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import type { PendingAction } from '@/composables/useActionDialog'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps<{ request: PendingAction }>()
const fieldId = useId()
const value = ref(props.request.input?.initial ?? '')
const incomplete = computed(() => Boolean(props.request.input?.required && !value.value))

function submit() {
  if (!incomplete.value) props.request.finish(value.value)
}

onBeforeUnmount(() => {
  value.value = ''
  props.request.finish(null)
})
</script>
