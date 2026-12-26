<template>
  <AuthLayout :title="stepTitle" :class="{ 'ag-auth-checked': turnstileEnabled && turnstileSiteKey }">
    <!-- Two-step verification and the terms take the form's own place in the frame. -->
    <TotpLoginModal
      v-if="show2FAModal"
      ref="totpModalRef"
      :temp-token="totpTempToken"
      :user-email-masked="totpUserEmailMasked"
      @verify="handle2FAVerify"
      @cancel="handle2FACancel"
    />
    <LoginAgreementDialog
      v-else-if="agreementOpen"
      :documents="loginAgreementDocuments"
      :updated-at="loginAgreementUpdatedAt"
      @accept="acceptLoginAgreement"
      @reject="rejectLoginAgreement"
    />
    <form v-show="!show2FAModal && !agreementOpen" class="ag-auth-step" @submit.prevent="handleLogin">
      <div class="ag-auth-step ag-auth-stage">
        <div class="ag-form ag-auth-body">
          <div>
            <label for="email" class="input-label">{{ t('auth.emailLabel') }}</label>
            <input
              id="email"
              v-model="formData.email"
              type="email"
              required
              autofocus
              autocomplete="email"
              :disabled="authActionDisabled"
              class="input"
              :class="{ 'input-error': errors.email }"
              :aria-invalid="errors.email ? true : undefined"
              :aria-describedby="errors.email ? 'email-error' : undefined"
            />
            <p v-if="errors.email" id="email-error" class="input-error-text">{{ errors.email }}</p>
          </div>
          <div>
            <label for="password" class="input-label">{{ t('auth.passwordLabel') }}</label>
            <div class="relative">
              <input
                id="password"
                v-model="formData.password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="current-password"
                :disabled="authActionDisabled"
                class="input pr-11"
                :class="{ 'input-error': errors.password }"
                :aria-invalid="errors.password ? true : undefined"
                :aria-describedby="errors.password ? 'password-error' : undefined"
              />
              <RevealButton v-model="showPassword" :disabled="authActionDisabled" aria-controls="password" />
            </div>
            <p v-if="errors.password" id="password-error" class="input-error-text">{{ errors.password }}</p>
          </div>
          <router-link v-if="passwordResetEnabled && !backendModeEnabled" to="/forgot-password" class="ag-auth-line">
            {{ t('auth.forgotPassword') }}
          </router-link>
        </div>

        <div v-if="captchaEnabled" class="ag-auth-captcha">
          <TurnstileWidget
            ref="turnstileRef"
            :turnstile-enabled="turnstileEnabled"
            :turnstile-site-key="turnstileSiteKey"
            :tencent-enabled="tencentCaptchaEnabled"
            :tencent-app-id="tencentCaptchaAppId"
            :tencent-region="tencentCaptchaRegion"
            :aliyun-enabled="aliyunCaptchaEnabled"
            :aliyun-scene-id="aliyunCaptchaSceneId"
            :aliyun-prefix="aliyunCaptchaPrefix"
            :aliyun-region="aliyunCaptchaRegion"
            @verify="onTurnstileVerify"
            @expire="onTurnstileExpire"
            @error="onTurnstileError"
          />
        </div>

        <LoginAgreementPrompt
          v-if="loginAgreementEnabled"
          :accepted="agreementAccepted"
          :documents="loginAgreementDocuments"
          :mode="loginAgreementMode"
          @accept="acceptLoginAgreement"
          @reject="rejectLoginAgreement"
          @open="showAgreementModal = true"
        />

        <div class="ag-floor" data-bleed>
          <router-link
            v-if="!backendModeEnabled && registrationEnabled"
            to="/register"
            class="btn btn-secondary"
          >
            {{ t('auth.signUp') }}
          </router-link>
          <button
            ref="submitButton"
            type="submit"
            :disabled="authActionDisabled || (turnstileEnabled && !turnstileToken)"
            class="btn btn-primary"
          >
            <Icon v-if="isLoading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ isLoading ? t('auth.signingIn') : t('auth.signIn') }}
          </button>
        </div>
      </div>

      <!-- Why the last try stopped, or what the check before it still needs; it stands under the floor, so the button
           that was pressed does not move. -->
      <p v-if="errors.turnstile || errorMessage" role="alert" data-testid="login-error" class="ag-auth-error">{{ errors.turnstile || errorMessage }}</p>

      <div
        v-if="showPasskeyLogin || showOAuthLogin"
        class="ag-auth-doors"
        role="group"
        :aria-label="t('auth.oauthOrContinue')"
        :data-doors="doorCount"
        :style="{ '--doors': doorCount }"
      >
        <button
          v-if="showPasskeyLogin"
          type="button"
          class="btn btn-secondary w-full ag-auth-door"
          :disabled="authActionDisabled"
          :aria-label="passkeyLoading ? t('auth.passkeySigningIn') : t('auth.passkeySignIn')"
          @click="handlePasskeyLogin"
        >
          <Icon v-if="passkeyLoading" name="loading" class="animate-spin" aria-hidden="true" />
          <Icon v-else name="key" aria-hidden="true" />
          Passkey
        </button>
        <EmailOAuthButtons
          :disabled="authActionDisabled"
          :github-enabled="githubOAuthEnabled"
          :google-enabled="googleOAuthEnabled"
          @start="handleOAuthStart"
        />
        <LinuxDoOAuthSection v-if="linuxdoOAuthEnabled" :disabled="authActionDisabled" @start="handleOAuthStart" />
        <DingTalkOAuthSection v-if="dingtalkOAuthEnabled" :disabled="authActionDisabled" @start="handleOAuthStart" />
        <WechatOAuthSection v-if="wechatOAuthEnabled" :disabled="authActionDisabled" @start="handleOAuthStart" />
        <OidcOAuthSection
          v-if="oidcOAuthEnabled"
          :disabled="authActionDisabled"
          :provider-name="oidcOAuthProviderName"
          @start="handleOAuthStart"
        />
      </div>
    </form>
  </AuthLayout>
</template>

<script setup lang="ts">
import RevealButton from '@/components/common/RevealButton.vue'
import { computed, nextTick, ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import LinuxDoOAuthSection from '@/components/auth/LinuxDoOAuthSection.vue'
import DingTalkOAuthSection from '@/components/auth/DingTalkOAuthSection.vue'
import OidcOAuthSection from '@/components/auth/OidcOAuthSection.vue'
import WechatOAuthSection from '@/components/auth/WechatOAuthSection.vue'
import EmailOAuthButtons from '@/components/auth/EmailOAuthButtons.vue'
import LoginAgreementDialog from '@/components/auth/LoginAgreementDialog.vue'
import LoginAgreementPrompt from '@/components/auth/LoginAgreementPrompt.vue'
import TotpLoginModal from '@/components/auth/TotpLoginModal.vue'
import { focusFirstFault } from '@/components/auth/fieldFaults'
import Icon from '@/components/icons/Icon.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthStore, useAppStore } from '@/stores'
import {
  buildOAuthLoginStartURL,
  getPublicSettings,
  isTotp2FARequired,
  isWeChatWebOAuthEnabled,
  startOAuthLogin,
  type OAuthLoginStart
} from '@/api/auth'
import type {
  ActionCaptchaRequestProof,
  LoginAgreementDocument,
  TotpLoginResponse
} from '@/types'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { clearAllAffiliateReferralCodes } from '@/utils/oauthAffiliate'

const { t } = useI18n()
const LOGIN_AGREEMENT_STORAGE_KEY = 'sub2api_login_agreement_consent'

// ==================== Router & Stores ====================

const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const passkeyLoading = ref<boolean>(false)
const errorMessage = ref<string>('')
const showPassword = ref<boolean>(false)
const publicSettingsLoaded = ref<boolean>(false)

// Public settings. The server injects them into the page, so the first frame already has its final rooms; every action
// still waits for the answer of the request below.
const injected = appStore.cachedPublicSettings
const registrationEnabled = ref<boolean>(injected?.registration_enabled === true)
const turnstileEnabled = ref<boolean>(injected?.turnstile_enabled === true)
const turnstileSiteKey = ref<string>(injected?.turnstile_site_key || '')
const tencentCaptchaEnabled = ref<boolean>(injected?.tencent_captcha_enabled === true)
const tencentCaptchaAppId = ref<string>(injected?.tencent_captcha_app_id || '')
const tencentCaptchaRegion = ref<string>(injected?.tencent_captcha_region || 'cn')
const aliyunCaptchaEnabled = ref<boolean>(injected?.aliyun_captcha_enabled === true)
const aliyunCaptchaSceneId = ref<string>(injected?.aliyun_captcha_scene_id || '')
const aliyunCaptchaPrefix = ref<string>(injected?.aliyun_captcha_prefix || '')
const aliyunCaptchaRegion = ref<string>(injected?.aliyun_captcha_region || 'cn')
const linuxdoOAuthEnabled = ref<boolean>(injected?.linuxdo_oauth_enabled === true)
const dingtalkOAuthEnabled = ref<boolean>(injected?.dingtalk_oauth_enabled === true)
const wechatOAuthEnabled = ref<boolean>(injected ? isWeChatWebOAuthEnabled(injected) : false)
const backendModeEnabled = ref<boolean>(injected?.backend_mode_enabled === true)
const oidcOAuthEnabled = ref<boolean>(injected?.oidc_oauth_enabled === true)
const oidcOAuthProviderName = ref<string>(injected?.oidc_oauth_provider_name || 'OIDC')
const githubOAuthEnabled = ref<boolean>(injected?.github_oauth_enabled === true)
const googleOAuthEnabled = ref<boolean>(injected?.google_oauth_enabled === true)
const passwordResetEnabled = ref<boolean>(injected?.password_reset_enabled === true)
const passkeyEnabled = ref<boolean>(injected?.passkey_enabled === true)
const loginAgreementEnabled = ref<boolean>(false)
const loginAgreementMode = ref<'modal' | 'checkbox' | string>('modal')
const loginAgreementUpdatedAt = ref<string>('')
const loginAgreementRevision = ref<string>('')
const loginAgreementDocuments = ref<LoginAgreementDocument[]>([])
const agreementAccepted = ref<boolean>(false)
const showAgreementModal = ref<boolean>(false)

// Turnstile
const turnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const turnstileToken = ref<string>('')
const tencentCaptchaRandstr = ref<string>('')
const aliyunCaptchaReady = computed(
  () =>
    aliyunCaptchaEnabled.value &&
    Boolean(aliyunCaptchaSceneId.value) &&
    Boolean(aliyunCaptchaPrefix.value)
)
// 动作触发式验证码（腾讯/阿里云）：提交、OAuth 启动、passkey 时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

// 2FA state
const show2FAModal = ref<boolean>(false)
const totpTempToken = ref<string>('')
const totpUserEmailMasked = ref<string>('')
const totpModalRef = ref<InstanceType<typeof TotpLoginModal> | null>(null)
const submitButton = ref<HTMLButtonElement | null>(null)
let loginTrigger: HTMLElement | null = null

const formData = reactive({
  email: '',
  password: ''
})

const errors = reactive({
  email: '',
  password: '',
  turnstile: ''
})

const agreementGateActive = computed(
  () => loginAgreementEnabled.value && !agreementAccepted.value
)

const authActionDisabled = computed(
  () => isLoading.value || passkeyLoading.value || !publicSettingsLoaded.value || agreementGateActive.value
)

const showPasskeyLogin = computed(
  () => passkeyEnabled.value && typeof window.PublicKeyCredential !== 'undefined'
)

const showOAuthLogin = computed(
  () =>
    !backendModeEnabled.value &&
    (linuxdoOAuthEnabled.value ||
      dingtalkOAuthEnabled.value ||
      wechatOAuthEnabled.value ||
      oidcOAuthEnabled.value ||
      githubOAuthEnabled.value ||
      googleOAuthEnabled.value)
)

const doorCount = computed(
  () =>
    [
      showPasskeyLogin,
      githubOAuthEnabled,
      googleOAuthEnabled,
      linuxdoOAuthEnabled,
      dingtalkOAuthEnabled,
      wechatOAuthEnabled,
      oidcOAuthEnabled
    ].filter((door) => door.value).length
)

const agreementOpen = computed(() => loginAgreementEnabled.value && showAgreementModal.value)
const stepTitle = computed(() => {
  if (show2FAModal.value) return t('profile.totp.loginTitle')
  return agreementOpen.value ? t('legal.loginAgreementPrompt.dialogTitle') : t('auth.welcomeBack')
})

// ==================== Lifecycle ====================

if (injected) applyLoginAgreementSettings(injected)

onMounted(async () => {
  const expiredFlag = sessionStorage.getItem('auth_expired')
  if (expiredFlag) {
    sessionStorage.removeItem('auth_expired')
    // A warning, not a failed try: the toast alone says it.
    appStore.showWarning(t('auth.reloginRequired'))
  }

  try {
    const settings = await getPublicSettings()
    registrationEnabled.value = settings.registration_enabled === true
    turnstileEnabled.value = settings.turnstile_enabled
    turnstileSiteKey.value = settings.turnstile_site_key || ''
    tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
    tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
    tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
    aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
    aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
    aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
    aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
    linuxdoOAuthEnabled.value = settings.linuxdo_oauth_enabled
    dingtalkOAuthEnabled.value = settings.dingtalk_oauth_enabled ?? false
    wechatOAuthEnabled.value = isWeChatWebOAuthEnabled(settings)
    backendModeEnabled.value = settings.backend_mode_enabled
    oidcOAuthEnabled.value = settings.oidc_oauth_enabled
    oidcOAuthProviderName.value = settings.oidc_oauth_provider_name || 'OIDC'
    githubOAuthEnabled.value = settings.github_oauth_enabled
    googleOAuthEnabled.value = settings.google_oauth_enabled
    backendModeEnabled.value = settings.backend_mode_enabled
    passwordResetEnabled.value = settings.password_reset_enabled
    passkeyEnabled.value = settings.passkey_enabled === true
    applyLoginAgreementSettings(settings)
  } catch (error) {
    console.error('Failed to load public settings:', error)
    loginAgreementEnabled.value = false
    agreementAccepted.value = true
  } finally {
    publicSettingsLoaded.value = true
  }
})

// ==================== Login Agreement ====================

function applyLoginAgreementSettings(settings: {
  login_agreement_enabled?: boolean
  login_agreement_mode?: string
  login_agreement_updated_at?: string
  login_agreement_revision?: string
  login_agreement_documents?: LoginAgreementDocument[]
}): void {
  const documents = Array.isArray(settings.login_agreement_documents)
    ? settings.login_agreement_documents.filter((doc) => doc.title?.trim())
    : []
  loginAgreementDocuments.value = documents
  loginAgreementEnabled.value = settings.login_agreement_enabled === true && documents.length > 0
  loginAgreementMode.value = settings.login_agreement_mode === 'checkbox' ? 'checkbox' : 'modal'
  loginAgreementUpdatedAt.value = settings.login_agreement_updated_at || ''
  loginAgreementRevision.value =
    settings.login_agreement_revision ||
    `${loginAgreementUpdatedAt.value}:${documents.map((doc) => `${doc.id}:${doc.title}`).join('|')}`

  agreementAccepted.value = !loginAgreementEnabled.value || hasAcceptedLoginAgreement(loginAgreementRevision.value)
  showAgreementModal.value =
    loginAgreementEnabled.value && !agreementAccepted.value && loginAgreementMode.value !== 'checkbox'
}

function hasAcceptedLoginAgreement(revision: string): boolean {
  if (!revision) {
    return false
  }
  try {
    const raw = localStorage.getItem(LOGIN_AGREEMENT_STORAGE_KEY)
    if (!raw) {
      return false
    }
    const parsed = JSON.parse(raw) as { revision?: string }
    return parsed.revision === revision
  } catch {
    return false
  }
}

function acceptLoginAgreement(): void {
  if (loginAgreementRevision.value) {
    localStorage.setItem(
      LOGIN_AGREEMENT_STORAGE_KEY,
      JSON.stringify({
        revision: loginAgreementRevision.value,
        accepted_at: new Date().toISOString()
      })
    )
  }
  agreementAccepted.value = true
  showAgreementModal.value = false
}

function rejectLoginAgreement(): void {
  localStorage.removeItem(LOGIN_AGREEMENT_STORAGE_KEY)
  agreementAccepted.value = false
  showAgreementModal.value = false
  appStore.showWarning(t('legal.loginAgreementPrompt.loginRejectedWarning'))
}

// ==================== Turnstile Handlers ====================

function onTurnstileVerify(token: string, randstr = ''): void {
  turnstileToken.value = token
  tencentCaptchaRandstr.value = randstr
  errors.turnstile = ''
}

function onTurnstileExpire(renewed = false): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = renewed ? '' : t('auth.turnstileExpired')
}

function onTurnstileError(): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = t('auth.turnstileFailed')
}

function resetCaptchaProof(): void {
  turnstileRef.value?.reset()
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = ''
}

async function acquireActionProof(): Promise<boolean> {
  if (!actionCaptchaEnabled.value) return true

  const proof = await turnstileRef.value?.verifyAction()
  if (!proof) return false

  turnstileToken.value = proof.token
  tencentCaptchaRandstr.value = proof.randstr
  return true
}

// ==================== Validation ====================

function validateForm(): boolean {
  // Reset errors
  errors.email = ''
  errors.password = ''
  errors.turnstile = ''

  let isValid = true

  if (agreementGateActive.value) {
    appStore.showWarning(t('legal.loginAgreementPrompt.loginRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return false
  }

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  }

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
    isValid = false
  }

  // Turnstile validation
  if (turnstileEnabled.value && !turnstileToken.value) {
    errors.turnstile = t('auth.completeVerification')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleLogin(event: Event): Promise<void> {
  // Clear previous error
  errorMessage.value = ''

  // Validate form
  if (!validateForm()) {
    focusFirstFault(event)
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  // Disabling the form during sign-in clears the browser's active element.
  const active = document.activeElement
  loginTrigger = active instanceof HTMLElement && submitButton.value?.form?.contains(active)
    ? active
    : submitButton.value
  isLoading.value = true

  try {
    const proof = {
      turnstile_token: turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined
    }
    const response = await authStore.login({ email: formData.email, password: formData.password, ...proof })

    // Check if 2FA is required
    if (isTotp2FARequired(response)) {
      const totpResponse = response as TotpLoginResponse
      totpTempToken.value = totpResponse.temp_token || ''
      totpUserEmailMasked.value = totpResponse.user_email_masked || ''
      show2FAModal.value = true
      isLoading.value = false
      return
    }

    // Show success toast
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))

    // Redirect to dashboard or intended route
    const redirectTo = (router.currentRoute.value.query.redirect as string) || '/dashboard'
    await router.push(redirectTo)
  } catch (error: unknown) {
    errorMessage.value = extractI18nErrorMessage(error, t, 'auth.errors', t('auth.loginFailed'))

    // Also show error toast
    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}

async function handlePasskeyLogin(): Promise<void> {
  if (agreementGateActive.value) {
    appStore.showWarning(t('legal.loginAgreementPrompt.loginRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return
  }

  errorMessage.value = ''
  passkeyLoading.value = true
  try {
    let proof: ActionCaptchaRequestProof | undefined
    if (actionCaptchaEnabled.value) {
      const result = await turnstileRef.value?.verifyAction()
      if (!result) return
      proof = tencentCaptchaEnabled.value
        ? {
            tencent_captcha_ticket: result.token,
            tencent_captcha_randstr: result.randstr
          }
        : { turnstile_token: result.token }
    }

    await authStore.loginWithPasskey(proof)
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))
    const redirectTo = (router.currentRoute.value.query.redirect as string) || '/dashboard'
    await router.push(redirectTo)
  } catch (error: unknown) {
    // The browser's own faults carry technical English; only the server's answers are worth passing on.
    errorMessage.value = error instanceof DOMException
      ? t(error.name === 'NotAllowedError' ? 'auth.passkeyCancelled' : 'auth.passkeyFailed')
      : extractI18nErrorMessage(error, t, 'auth.errors', t('auth.passkeyFailed'))
    appStore.showError(errorMessage.value)
  } finally {
    if (actionCaptchaEnabled.value) {
      resetCaptchaProof()
    }
    passkeyLoading.value = false
  }
}

async function handleOAuthStart(request: OAuthLoginStart): Promise<void> {
  if (authActionDisabled.value) return

  if (!actionCaptchaEnabled.value) {
    window.location.href = buildOAuthLoginStartURL(request)
    return
  }

  errorMessage.value = ''
  isLoading.value = true
  try {
    const proof = await turnstileRef.value?.verifyAction()
    if (!proof) return

    const result = await startOAuthLogin(
      request,
      tencentCaptchaEnabled.value
        ? {
            tencent_captcha_ticket: proof.token,
            tencent_captcha_randstr: proof.randstr
          }
        : { turnstile_token: proof.token }
    )
    window.location.href = result.authorize_url
  } catch (error: unknown) {
    errorMessage.value = extractI18nErrorMessage(
      error,
      t,
      'auth.errors',
      t('auth.turnstileFailed')
    )
    appStore.showError(errorMessage.value)
  } finally {
    resetCaptchaProof()
    isLoading.value = false
  }
}

// ==================== 2FA Handlers ====================

async function handle2FAVerify(code: string): Promise<void> {
  if (totpModalRef.value) {
    totpModalRef.value.setVerifying(true)
  }

  try {
    await authStore.login2FA(totpTempToken.value, code)

    // Close modal and show success
    show2FAModal.value = false
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))

    // Redirect to dashboard or intended route
    const redirectTo = (router.currentRoute.value.query.redirect as string) || '/dashboard'
    await router.push(redirectTo)
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { message?: string } } }
    const message = err.response?.data?.message || err.message || t('profile.totp.loginFailed')

    if (totpModalRef.value) {
      totpModalRef.value.setError(message)
      totpModalRef.value.setVerifying(false)
    }
  }
}

function handle2FACancel(): void {
  show2FAModal.value = false
  totpTempToken.value = ''
  totpUserEmailMasked.value = ''
  nextTick(() => {
    if (loginTrigger?.isConnected) loginTrigger.focus({ preventScroll: true })
    loginTrigger = null
  })
}
</script>
