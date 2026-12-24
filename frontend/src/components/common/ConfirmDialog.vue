<template>
  <BaseDialog
    :show="show"
    :title="title"
    width="narrow"
    :description-id="subject ? `${subjectId} ${messageId}` : messageId"
    :show-close-button="showCloseButton"
    @close="handleCancel"
  >
    <div class="ag-ask">
      <!-- Who or what first, then what follows. -->
      <p v-if="subject" :id="subjectId" class="text-sm font-medium [overflow-wrap:anywhere]"><BreakingText :text="subject" /></p>
      <p :id="messageId" class="whitespace-pre-line text-sm [overflow-wrap:anywhere]" :class="{ 'text-gray-600 dark:text-gray-400': subject }">{{ message }}</p>
      <slot></slot>
    </div>

    <template #footer>
      <div>
        <button v-if="!hideCancel" type="button" class="btn btn-secondary" @click="handleCancel">
          {{ cancelText }}
        </button>
        <button
          type="button"
          class="btn max-w-full whitespace-normal [overflow-wrap:anywhere]"
          :class="danger ? 'btn-danger' : 'btn-primary'"
          :disabled="confirmDisabled"
          @click="handleConfirm"
        >
          {{ confirmText }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from './BaseDialog.vue'
import BreakingText from './BreakingText.vue'

const { t } = useI18n()
const messageId = useId()
const subjectId = useId()

interface Props {
  show: boolean
  title: string
  message: string
  subject?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  confirmDisabled?: boolean
  hideCancel?: boolean
  showCloseButton?: boolean
}

interface Emits {
  (e: 'confirm'): void
  (e: 'cancel'): void
}

const props = withDefaults(defineProps<Props>(), {
  danger: false,
  showCloseButton: true
})

const confirmText = computed(() => props.confirmText || t('common.confirm'))
const cancelText = computed(() => props.cancelText || t('common.cancel'))

const emit = defineEmits<Emits>()

const handleConfirm = () => {
  if (!props.confirmDisabled) emit('confirm')
}

const handleCancel = () => {
  emit('cancel')
}
</script>
