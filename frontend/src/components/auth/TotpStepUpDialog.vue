<template>
  <OtpDialog v-if="controller.visible.value" v-slot="{ titleId }" class="z-[60]" :busy="verifying" dismiss-on-backdrop @cancel="handleCancel">
    <div class="relative min-w-0 w-full max-w-md transform rounded-xl bg-white p-6 shadow-xl transition-all dark:bg-dark-800">
      <div class="mb-6 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900/30">
          <Icon name="lock" size="lg" class="text-primary-600 dark:text-primary-400" />
        </div>
        <h3 :id="titleId" class="mt-4 text-xl font-semibold text-gray-900 dark:text-white">
          {{ t('stepUp.title') }}
        </h3>
        <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {{ t('stepUp.hint') }}
        </p>
      </div>

      <div class="mb-6">
        <OtpDigits ref="digits" :disabled="verifying" @change="onCode" />
        <div v-if="verifying" class="mt-3 flex items-center justify-center gap-2 text-sm text-gray-500">
          <Icon name="loading" size="sm" class="animate-spin text-primary-500" aria-hidden="true" />
          {{ t('common.verifying') }}
        </div>
      </div>

      <button
        type="button"
        class="btn btn-secondary w-full"
        :disabled="verifying"
        @click="handleCancel"
      >
        {{ t('common.cancel') }}
      </button>
    </div>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDigits from './OtpDigits.vue'
import OtpDialog from './OtpDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { totpAPI } from '@/api'
import type { StepUpController } from '@/composables/useStepUp'

const props = defineProps<{
  controller: StepUpController
}>()

const { t } = useI18n()
const appStore = useAppStore()

const verifying = ref(false)
const digits = ref<InstanceType<typeof OtpDigits> | null>(null)

function onCode(code: string) {
  if (!verifying.value && code.length === 6) void submit(code)
}

async function submit(otp: string) {
  verifying.value = true
  try {
    await totpAPI.stepUp(otp)
    verifying.value = false
    props.controller.onVerified()
  } catch (err: any) {
    verifying.value = false
    appStore.showError(err?.message || t('stepUp.verifyFailed'))
    nextTick(() => digits.value?.reset())
  }
}

function handleCancel() {
  if (!verifying.value) props.controller.onCancel()
}
</script>
