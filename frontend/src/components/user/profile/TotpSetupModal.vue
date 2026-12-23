<template>
  <OtpDialog v-slot="{ titleId }" class="z-50" :busy="methodLoading || setupLoading || verifying" dismiss-on-backdrop @cancel="emit('close')">
    <div class="ag-modal-panel relative min-w-0 w-full max-w-md p-6">
      <!-- Header -->
      <div class="mb-6 text-center">
        <h3 :id="titleId" class="text-xl font-semibold text-gray-900 dark:text-white">
          {{ t('profile.totp.setupTitle') }}
        </h3>
        <p ref="instructions" tabindex="-1" class="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {{ stepDescription }}
        </p>
      </div>

      <!-- Step 0: Identity Verification -->
      <div v-if="step === 0" class="space-y-6">
        <!-- Loading verification method -->
        <div v-if="methodLoading" class="flex items-center justify-center py-8">
          <LoadingSpinner size="xl" />
        </div>

        <form v-else class="space-y-6" @submit.prevent="handleVerifyAndSetup">
          <!-- Email verification -->
          <div v-if="verificationMethod === 'email'" class="space-y-4">
            <div>
              <label :for="`${fieldId}-verify-form-email-code`" class="input-label">{{ t('profile.totp.emailCode') }}</label>
              <div class="flex flex-wrap items-center gap-2">
                <input :id="`${fieldId}-verify-form-email-code`"
                  v-model="verifyForm.emailCode"
                  type="text"
                  maxlength="6"
                  inputmode="numeric"
                  :disabled="setupLoading"
                  class="input min-w-0 flex-[1_1_11rem]" autocomplete="one-time-code"
                  :placeholder="t('profile.totp.enterEmailCode')"
                />
                <button
                  type="button"
                  class="btn btn-secondary whitespace-nowrap"
                  :disabled="setupLoading || sendingCode || codeCooldown > 0"
                  @click="handleSendCode"
                >
                  {{ codeCooldown > 0 ? `${codeCooldown}s` : (sendingCode ? t('common.sending') : t('profile.totp.sendCode')) }}
                </button>
              </div>
            </div>
          </div>

          <!-- Password verification -->
          <div v-else class="space-y-4">
            <div>
              <label :for="`${fieldId}-verify-form-password`" class="input-label">{{ t('profile.currentPassword') }}</label>
              <input :id="`${fieldId}-verify-form-password`"
                v-model="verifyForm.password"
                type="password"
                :disabled="setupLoading"
                autocomplete="current-password"
                class="input"
                :placeholder="t('profile.totp.enterPassword')"
              />
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button type="button" class="btn btn-secondary" :disabled="setupLoading" @click="$emit('close')">
              {{ t('common.cancel') }}
            </button>
            <button
              type="submit"
              class="btn btn-primary"
              :disabled="!canProceedFromVerify || setupLoading"
            >
              {{ setupLoading ? t('common.loading') : t('common.next') }}
            </button>
          </div>
        </form>
      </div>

      <!-- Step 1: Show QR Code -->
      <div v-if="step === 1" class="space-y-6">
        <!-- QR Code and Secret -->
        <template v-if="setupData">
          <div class="flex justify-center">
            <div class="rounded-lg border border-gray-200 p-4 bg-white dark:border-dark-600 dark:bg-white">
              <img :src="qrCodeDataUrl" :alt="t('profile.totp.qrCode')" class="h-auto w-48 max-w-full" />
            </div>
          </div>

          <div class="text-center">
            <p class="text-sm text-gray-500 dark:text-gray-400 mb-2">
              {{ t('profile.totp.manualEntry') }}
            </p>
            <div class="flex items-center justify-center gap-2">
              <code class="min-w-0 break-all py-2 font-mono text-sm">
                {{ setupData.secret }}
              </code>
              <button
                :aria-label="t('common.copy')"
                type="button"
                class="shrink-0 p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-dark-700"
                @click="copySecret"
              >
                <Icon name="clipboard" size="md" />
              </button>
            </div>
          </div>
        </template>

        <div class="flex justify-end gap-3 pt-4">
          <button type="button" class="btn btn-secondary" @click="$emit('close')">
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="!setupData"
            @click="step = 2"
          >
            {{ t('common.next') }}
          </button>
        </div>
      </div>

      <!-- Step 2: Verify Code -->
      <div v-if="step === 2" class="space-y-6">
        <form @submit.prevent="handleVerify">
          <div class="mb-6">
            <p class="input-label text-center mb-3">{{ t('profile.totp.enterCode') }}</p>
            <OtpDigits ref="digits" v-model="code" :disabled="verifying" />
          </div>

          <div class="flex justify-end gap-3">
            <button type="button" class="btn btn-secondary" :disabled="verifying" @click="step = 1">
              {{ t('common.back') }}
            </button>
            <button
              type="submit"
              class="btn btn-primary"
              :disabled="verifying || code.join('').length !== 6"
            >
              {{ verifying ? t('common.verifying') : t('profile.totp.verify') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDialog from '@/components/auth/OtpDialog.vue'
import OtpDigits from '@/components/auth/OtpDigits.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import { useId, ref, onMounted, onUnmounted, nextTick, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { totpAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { TotpSetupResponse } from '@/types'
import QRCode from 'qrcode'

const fieldId = useId()

const emit = defineEmits<{
  close: []
  success: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

// Step: 0 = verify identity, 1 = QR code, 2 = verify TOTP code
const step = ref(0)
const methodLoading = ref(true)
const verificationMethod = ref<'email' | 'password'>('password')
const verifyForm = ref({ emailCode: '', password: '' })
const sendingCode = ref(false)
let disposed = false
const codeCooldown = ref(0)
const cooldownTimer = ref<ReturnType<typeof setInterval> | null>(null)

const setupLoading = ref(false)
const setupData = ref<TotpSetupResponse | null>(null)
const verifying = ref(false)
const code = ref<string[]>(['', '', '', '', '', ''])
const digits = ref<InstanceType<typeof OtpDigits> | null>(null)
const instructions = ref<HTMLElement | null>(null)
const qrCodeDataUrl = ref('')

const stepDescription = computed(() => {
  switch (step.value) {
    case 0:
      return verificationMethod.value === 'email'
        ? t('profile.totp.verifyEmailFirst')
        : t('profile.totp.verifyPasswordFirst')
    case 1:
      return t('profile.totp.setupStep1')
    case 2:
      return t('profile.totp.setupStep2')
    default:
      return ''
  }
})

const canProceedFromVerify = computed(() => {
  if (verificationMethod.value === 'email') {
    return verifyForm.value.emailCode.length === 6
  }
  return verifyForm.value.password.length > 0
})

// Generate QR code as base64 when setupData changes
watch(
  () => setupData.value?.qr_code_url,
  async (url) => {
    if (url) {
      try {
        qrCodeDataUrl.value = await QRCode.toDataURL(url, {
          width: 200,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        })
      } catch (err) {
        console.error('Failed to generate QR code:', err)
      }
    }
  },
  { immediate: true }
)

watch(step, value => {
  if (value === 1) instructions.value?.focus()
  if (value === 2) digits.value?.focus()
}, { flush: 'post' })

const copySecret = async () => {
  if (setupData.value) {
    try {
      await navigator.clipboard.writeText(setupData.value.secret)
      appStore.showSuccess(t('common.copied'))
    } catch {
      appStore.showError(t('common.copyFailed'))
    }
  }
}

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

const handleVerifyAndSetup = async () => {
  if (setupLoading.value || !canProceedFromVerify.value) return
  setupLoading.value = true

  try {
    const request = verificationMethod.value === 'email'
      ? { email_code: verifyForm.value.emailCode }
      : { password: verifyForm.value.password }

    setupData.value = await totpAPI.initiateSetup(request)
    step.value = 1
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.setupFailed')))
  } finally {
    setupLoading.value = false
  }
}

const handleVerify = async () => {
  const totpCode = code.value.join('')
  if (verifying.value || totpCode.length !== 6 || !setupData.value) return

  verifying.value = true

  try {
    await totpAPI.enable({
      totp_code: totpCode,
      setup_token: setupData.value.setup_token
    })
    appStore.showSuccess(t('profile.totp.enableSuccess'))
    emit('success')
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.verifyFailed')))
    code.value = ['', '', '', '', '', '']
    nextTick(() => {
      digits.value?.focus()
    })
  } finally {
    verifying.value = false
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
