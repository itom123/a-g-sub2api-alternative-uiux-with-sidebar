<template>
  <AuthLayout
    :title="isSubmitted ? t('auth.resetEmailSent') : t('auth.forgotPasswordTitle')"
    :class="{ 'ag-auth-checked': turnstileEnabled && turnstileSiteKey }"
  >
    <div v-if="isSubmitted" class="ag-auth-step">
      <div class="ag-auth-body ag-auth-say" role="status">
        <p class="ag-auth-address"><BreakingText :text="formData.email" /></p>
        <p><Sentences :text="t('auth.resetEmailSentHint')" /></p>
      </div>
      <div class="ag-floor" data-bleed>
        <router-link to="/login" class="btn btn-primary">{{ t('auth.backToLogin') }}</router-link>
      </div>
    </div>

    <form v-else class="ag-auth-step" @submit.prevent="handleSubmit">
      <div class="ag-auth-step ag-auth-stage">
        <div class="ag-form ag-auth-body">
          <div class="ag-auth-solo">
            <label for="email" class="input-label">{{ t('auth.emailLabel') }}</label>
            <input
              id="email"
              v-model="formData.email"
              type="email"
              required
              autofocus
              autocomplete="email"
              :disabled="isLoading"
              class="input"
              :class="{ 'input-error': errors.email }"
              :aria-invalid="errors.email ? true : undefined"
              :aria-describedby="errors.email ? 'email-error' : undefined"
            />
            <p v-if="errors.email" id="email-error" class="input-error-text">{{ errors.email }}</p>
          </div>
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
        <div class="ag-floor" data-bleed>
          <router-link to="/login" class="btn btn-secondary">{{ t('auth.backToLogin') }}</router-link>
          <button type="submit" :disabled="isLoading || (turnstileEnabled && !turnstileToken)" class="btn btn-primary">
            <Icon v-if="isLoading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ isLoading ? t('auth.sendingResetLink') : t('auth.sendResetLink') }}
          </button>
        </div>
      </div>
      <!-- Why the last try stopped: under the floor, so the button that was pressed does not move. -->
      <p v-if="errors.turnstile || errorMessage" role="alert" class="ag-auth-error">{{ errors.turnstile || errorMessage }}</p>
    </form>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import Sentences from '@/components/auth/Sentences.vue'
import { focusFirstFault } from '@/components/auth/fieldFaults'
import BreakingText from '@/components/common/BreakingText.vue'
import Icon from '@/components/icons/Icon.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAppStore } from '@/stores'
import { getPublicSettings, forgotPassword } from '@/api/auth'

const { t } = useI18n()

// ==================== Stores ====================

const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSubmitted = ref<boolean>(false)
const errorMessage = ref<string>('')

// Public settings. The server injects them into the page, so the first frame already has its final rooms.
const injected = appStore.cachedPublicSettings
const turnstileEnabled = ref<boolean>(injected?.turnstile_enabled === true)
const turnstileSiteKey = ref<string>(injected?.turnstile_site_key || '')
const tencentCaptchaEnabled = ref<boolean>(injected?.tencent_captcha_enabled === true)
const tencentCaptchaAppId = ref<string>(injected?.tencent_captcha_app_id || '')
const tencentCaptchaRegion = ref<string>(injected?.tencent_captcha_region || 'cn')
const aliyunCaptchaEnabled = ref<boolean>(injected?.aliyun_captcha_enabled === true)
const aliyunCaptchaSceneId = ref<string>(injected?.aliyun_captcha_scene_id || '')
const aliyunCaptchaPrefix = ref<string>(injected?.aliyun_captcha_prefix || '')
const aliyunCaptchaRegion = ref<string>(injected?.aliyun_captcha_region || 'cn')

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
// 动作触发式验证码（腾讯/阿里云）：提交时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

const formData = reactive({
  email: ''
})

const errors = reactive({
  email: '',
  turnstile: ''
})

// ==================== Lifecycle ====================

onMounted(async () => {
  try {
    const settings = await getPublicSettings()
    turnstileEnabled.value = settings.turnstile_enabled
    turnstileSiteKey.value = settings.turnstile_site_key || ''
    tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
    tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
    tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
    aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
    aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
    aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
    aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
  } catch (error) {
    console.error('Failed to load public settings:', error)
  }
})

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
  errors.email = ''
  errors.turnstile = ''

  let isValid = true

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
    errors.email = t('auth.invalidEmail')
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

async function handleSubmit(event: Event): Promise<void> {
  errorMessage.value = ''

  if (!validateForm()) {
    focusFirstFault(event)
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  isLoading.value = true

  try {
    await forgotPassword({
      email: formData.email,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined
    })

    isSubmitted.value = true
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { detail?: string } } }

    if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.sendResetLinkFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}
</script>
