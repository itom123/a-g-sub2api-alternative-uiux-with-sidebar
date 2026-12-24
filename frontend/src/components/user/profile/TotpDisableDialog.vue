<template>
  <OtpDialog v-slot="{ titleId }" class="z-50" :busy="methodLoading || loading" dismiss-on-backdrop @cancel="emit('close')">
    <div class="ag-modal-panel modal-content relative max-w-md">
      <div class="modal-header"><h3 :id="titleId" class="modal-title">{{ t('profile.totp.disableTitle') }}</h3></div>

      <div v-if="methodLoading" class="modal-body totp-wait"><LoadingSpinner size="xl" /></div>

      <form v-else class="contents" @submit.prevent="handleDisable">
        <div class="modal-body totp-body">
          <p class="ag-ask">{{ t('profile.totp.disableWarning') }}</p>
          <div v-if="verificationMethod === 'email'">
            <label :for="`${fieldId}-email-code`" class="input-label">{{ t('profile.totp.emailCode') }}</label>
            <div class="code-pair">
              <input
                :id="`${fieldId}-email-code`"
                v-model="form.emailCode"
                type="text"
                maxlength="6"
                inputmode="numeric"
                :disabled="loading"
                class="input"
                autocomplete="one-time-code"
                :placeholder="t('profile.totp.enterEmailCode')"
              />
              <button type="button" class="btn btn-secondary" :disabled="loading || sendingCode || codeCooldown > 0" @click="handleSendCode">
                {{ codeCooldown > 0 ? `${codeCooldown}s` : (sendingCode ? t('common.sending') : t('profile.totp.sendCode')) }}
              </button>
            </div>
          </div>
          <div v-else>
            <label :for="`${fieldId}-password`" class="input-label">{{ t('profile.currentPassword') }}</label>
            <input
              :id="`${fieldId}-password`"
              v-model="form.password"
              type="password"
              :disabled="loading"
              autocomplete="current-password"
              class="input"
            />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('close')">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-danger" :disabled="loading || !canSubmit">{{ loading ? t('common.processing') : t('profile.totp.confirmDisable') }}</button>
        </div>
      </form>
    </div>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDialog from '@/components/auth/OtpDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useId, ref, onMounted, onUnmounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { totpAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'

const fieldId = useId()

const emit = defineEmits<{
  close: []
  success: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

const methodLoading = ref(true)
const verificationMethod = ref<'email' | 'password'>('password')
const loading = ref(false)
const sendingCode = ref(false)
let disposed = false
const codeCooldown = ref(0)
const cooldownTimer = ref<ReturnType<typeof setInterval> | null>(null)
const form = ref({
  emailCode: '',
  password: ''
})

const canSubmit = computed(() => {
  if (verificationMethod.value === 'email') {
    return form.value.emailCode.length === 6
  }
  return form.value.password.length > 0
})

const loadVerificationMethod = async () => {
  methodLoading.value = true
  try {
    const method = await totpAPI.getVerificationMethod()
    verificationMethod.value = method.method
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
    emit('close')
  } finally {
    methodLoading.value = false
  }
}

const handleSendCode = async () => {
  sendingCode.value = true
  try {
    await totpAPI.sendVerifyCode()
    if (disposed) return
    appStore.showSuccess(t('profile.totp.codeSent'))
    // Start cooldown
    codeCooldown.value = 60
    if (cooldownTimer.value) {
      clearInterval(cooldownTimer.value)
      cooldownTimer.value = null
    }
    cooldownTimer.value = setInterval(() => {
      codeCooldown.value--
      if (codeCooldown.value <= 0) {
        if (cooldownTimer.value) {
          clearInterval(cooldownTimer.value)
          cooldownTimer.value = null
        }
      }
    }, 1000)
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.sendCodeFailed')))
  } finally {
    sendingCode.value = false
  }
}

const handleDisable = async () => {
  if (loading.value || !canSubmit.value) return

  loading.value = true

  try {
    const request = verificationMethod.value === 'email'
      ? { email_code: form.value.emailCode }
      : { password: form.value.password }

    await totpAPI.disable(request)
    appStore.showSuccess(t('profile.totp.disableSuccess'))
    emit('success')
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.disableFailed')))
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadVerificationMethod()
})

onUnmounted(() => {
  disposed = true
  if (cooldownTimer.value) {
    clearInterval(cooldownTimer.value)
    cooldownTimer.value = null
  }
})
</script>

<style scoped>
.totp-body { display: grid; gap: calc(var(--ag-u) * 1.5); }
.totp-wait { display: grid; place-items: center; min-height: calc(var(--ag-u) * 10); }
/* The code and its button are one control cut in two equal halves. */
.code-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
:root body .code-pair > .btn:not(#ag) { justify-content: center; height: var(--ag-control); border-left: 0 !important; }
</style>
