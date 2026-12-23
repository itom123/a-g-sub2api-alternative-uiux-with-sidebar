<template>
  <OtpDialog v-slot="{ titleId }" class="z-50" :busy="methodLoading || loading" dismiss-on-backdrop @cancel="emit('close')">
    <div class="ag-modal-panel relative min-w-0 w-full max-w-md p-6">
      <!-- Header -->
      <div class="mb-6">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
          <Icon name="exclamationTriangle" size="lg" class="text-red-600 dark:text-red-400" />
        </div>
        <h3 :id="titleId" class="mt-4 text-center text-xl font-semibold text-gray-900 dark:text-white">
          {{ t('profile.totp.disableTitle') }}
        </h3>
        <p class="mt-2 text-center text-sm text-gray-500 dark:text-gray-400">
          {{ t('profile.totp.disableWarning') }}
        </p>
      </div>

      <!-- Loading verification method -->
      <div v-if="methodLoading" class="flex items-center justify-center py-8">
        <LoadingSpinner size="xl" />
      </div>

      <form v-else @submit.prevent="handleDisable" class="space-y-4">
        <!-- Email verification -->
        <div v-if="verificationMethod === 'email'">
          <label :for="`${fieldId}-email-code`" class="input-label">{{ t('profile.totp.emailCode') }}</label>
          <div class="flex flex-wrap items-center gap-2">
            <input :id="`${fieldId}-email-code`"
              v-model="form.emailCode"
              type="text"
              maxlength="6"
              inputmode="numeric"
              :disabled="loading"
              class="input min-w-0 flex-[1_1_11rem]" autocomplete="one-time-code"
              :placeholder="t('profile.totp.enterEmailCode')"
            />
            <button
              type="button"
              class="btn btn-secondary whitespace-nowrap"
              :disabled="loading || sendingCode || codeCooldown > 0"
              @click="handleSendCode"
            >
              {{ codeCooldown > 0 ? `${codeCooldown}s` : (sendingCode ? t('common.sending') : t('profile.totp.sendCode')) }}
            </button>
          </div>
        </div>

        <!-- Password verification -->
        <div v-else>
          <label :for="`${fieldId}-password`" class="input-label">
            {{ t('profile.currentPassword') }}
          </label>
          <input
            :id="`${fieldId}-password`"
            :disabled="loading"
            v-model="form.password"
            type="password"
            autocomplete="current-password"
            class="input"
            :placeholder="t('profile.totp.enterPassword')"
          />
        </div>

        <!-- Actions -->
        <div class="flex flex-wrap justify-end gap-3 pt-4">
          <button type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('close')">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="btn btn-danger"
            :disabled="loading || !canSubmit"
          >
            {{ loading ? t('common.processing') : t('profile.totp.confirmDisable') }}
          </button>
        </div>
      </form>
    </div>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDialog from '@/components/auth/OtpDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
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
