<template>
  <OtpDialog v-slot="{ titleId }" class="z-50" :busy="methodLoading || setupLoading || verifying" dismiss-on-backdrop @cancel="emit('close')">
    <!-- Three steps in one room of one size: who you are, the picture to scan, the number it gives back. Each is one sentence
         and one thing, and the buttons never move. -->
    <div class="ag-modal-panel modal-content relative max-w-md" :class="{ 'totp-phone': onPhone }">
      <div class="modal-header"><h3 :id="titleId" class="modal-title">{{ t('profile.totp.setupTitle') }}</h3></div>

      <div v-if="step === 0 && methodLoading" class="modal-body totp-body"><LoadingSpinner size="xl" /></div>

      <form v-else-if="step === 0" class="contents" @submit.prevent="handleVerifyAndSetup">
        <div class="modal-body totp-body">
          <p>{{ t(verificationMethod === 'email' ? 'profile.totp.verifyEmailFirst' : 'profile.totp.verifyPasswordFirst') }}</p>
          <div v-if="verificationMethod === 'email'" class="totp-field">
            <label :for="`${fieldId}-email-code`" class="input-label">{{ t('profile.totp.emailCode') }}</label>
            <div class="code-pair">
              <input
                :id="`${fieldId}-email-code`"
                v-model="verifyForm.emailCode"
                type="text"
                maxlength="6"
                inputmode="numeric"
                :disabled="setupLoading"
                class="input"
                autocomplete="one-time-code"
                :placeholder="t('profile.totp.enterEmailCode')"
              />
              <button type="button" class="btn btn-secondary" :disabled="setupLoading || sendingCode || codeCooldown > 0" @click="handleSendCode">
                {{ codeCooldown > 0 ? `${codeCooldown}s` : (sendingCode ? t('common.sending') : t('profile.totp.sendCode')) }}
              </button>
            </div>
          </div>
          <div v-else class="totp-field">
            <label :for="`${fieldId}-password`" class="input-label">{{ t('profile.currentPassword') }}</label>
            <input
              :id="`${fieldId}-password`"
              v-model="verifyForm.password"
              type="password"
              :disabled="setupLoading"
              autocomplete="current-password"
              class="input"
            />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" :disabled="setupLoading" @click="$emit('close')">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="!canProceedFromVerify || setupLoading">{{ setupLoading ? t('common.loading') : t('common.next') }}</button>
        </div>
      </form>

      <template v-else-if="step === 1">
        <div class="modal-body totp-body">
          <p ref="instructions" tabindex="-1">{{ t(appLink ? 'profile.totp.setupStep1Phone' : 'profile.totp.setupStep1') }}</p>
          <template v-if="setupData">
            <!-- A phone cannot scan its own screen: the link hands the account to the authenticator app on it. Some apps
                 open without adding it, so the key stays in view for the way back. -->
            <a v-if="appLink" :href="appLink" class="btn btn-secondary">{{ t('profile.totp.openApp') }}</a>
            <img :src="qrCodeDataUrl" :alt="t('profile.totp.qrCode')" class="totp-qr" />
            <div class="totp-secret">
              <p class="account-caption">{{ t(appLink ? 'profile.totp.manualEntryPhone' : 'profile.totp.manualEntry') }}</p>
              <div class="totp-key">
                <code>{{ setupData.secret }}</code>
                <button type="button" :aria-label="t('common.copy')" :title="t('common.copy')" @click="copySecret"><Icon name="clipboard" size="md" /></button>
              </div>
            </div>
          </template>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-primary" :disabled="!setupData" @click="step = 2">{{ t('common.next') }}</button>
        </div>
      </template>

      <form v-else class="contents" @submit.prevent="handleVerify">
        <div class="modal-body totp-body">
          <p>{{ t('profile.totp.setupStep2') }}</p>
          <OtpDigits ref="digits" v-model="code" :disabled="verifying" />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" :disabled="verifying" @click="step = 1">{{ t('common.back') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="verifying || code.join('').length !== 6">{{ verifying ? t('common.verifying') : t('profile.totp.verify') }}</button>
        </div>
      </form>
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
import { isMobileDevice } from '@/utils/device'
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
const onPhone = isMobileDevice()
const appLink = computed(() => {
  const url = setupData.value?.qr_code_url ?? ''
  return onPhone && url.startsWith('otpauth://') ? url : ''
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

<style scoped>
/* The height of the tallest step, the picture with its key, also where its sentence takes two lines. */
.totp-body { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-06); text-align: center; }
:root body .totp-body:not(#ag):not(#ag) { min-height: calc(var(--ag-space-05) * 26); }
.totp-body > p { text-wrap: balance; }
/* On a phone the button for the app joins them: a smaller picture and closer rows keep the step at the same height. */
.totp-phone .totp-body { gap: var(--ag-space-04); }
.totp-body > :deep(.otp-digits) { width: 100%; }
.totp-field { width: 100%; text-align: left; }
.totp-qr { width: 200px; max-width: 100%; height: auto; }
.totp-phone .totp-qr { width: var(--ag-space-13); }
.totp-secret { display: grid; justify-items: center; gap: var(--ag-space-02); }
/* The key stands on the axis; the copy mark at its right is answered by an empty square at its left. Only break-all gives
   balance places to break, so that a phone shows two even lines. */
.totp-key { display: grid; grid-template-columns: var(--ag-control) auto var(--ag-control); align-items: center; }
.totp-key > code { grid-column: 2; font-weight: 600; word-break: break-all; text-wrap: balance; user-select: all; }
.totp-key > button { display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); }
/* The step's words take focus so that they are read out; they are not a control, so no ring. */
:root body .totp-body > p:focus-visible:not(#ag) { outline: 0 !important; }
/* The code and the button that sends it: two free controls in equal halves. */
.code-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-gap-set); }
:root body .code-pair > .btn:not(#ag) { justify-content: center; height: var(--ag-control); }
</style>
