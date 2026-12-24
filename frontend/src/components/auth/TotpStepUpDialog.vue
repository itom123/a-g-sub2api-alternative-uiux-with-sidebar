<template>
  <OtpDialog v-if="controller.visible.value" v-slot="{ titleId }" class="z-[60]" :busy="verifying" dismiss-on-backdrop @cancel="handleCancel">
    <div class="modal-content relative w-full max-w-md">
      <header class="modal-header">
        <h3 :id="titleId" class="modal-title">{{ t('stepUp.title') }}</h3>
      </header>
      <div class="modal-body ag-ask">
        <OtpDigits ref="digits" class="w-full" :disabled="verifying" @change="onCode" />
        <!-- The hint keeps its place while the code is checked, so the dialog does not change its size. -->
        <p class="step-up-line">
          <span :class="{ invisible: verifying }">{{ t('stepUp.hint') }}</span>
          <span role="status">{{ verifying ? t('common.verifying') : '' }}</span>
        </p>
      </div>
      <footer class="modal-footer">
        <button type="button" class="btn btn-secondary" :disabled="verifying" @click="handleCancel">{{ t('common.cancel') }}</button>
      </footer>
    </div>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDigits from './OtpDigits.vue'
import OtpDialog from './OtpDialog.vue'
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

<style scoped>
.step-up-line { display: grid; }
.step-up-line > span { grid-area: 1 / 1; align-self: center; }
/* Chinese lines break after a mark, never inside a word, on a phone too. */
:root:lang(zh) body .step-up-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
