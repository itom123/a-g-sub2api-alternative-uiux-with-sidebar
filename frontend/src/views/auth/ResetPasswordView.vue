<template>
  <AuthLayout :title="stepTitle">
    <!-- An expired or broken link, and the password once it is set: the same room with one thing to say. -->
    <div v-if="isInvalidLink || isSuccess" class="ag-auth-step">
      <div class="ag-auth-body ag-auth-say">
        <p :role="isInvalidLink ? 'alert' : 'status'"><Sentences :text="isInvalidLink ? t('auth.invalidResetLinkHint') : t('auth.passwordResetSuccessHint')" /></p>
      </div>
      <div class="ag-floor" data-bleed>
        <template v-if="isInvalidLink">
          <router-link to="/login" class="btn btn-secondary">{{ t('auth.backToLogin') }}</router-link>
          <router-link to="/forgot-password" class="btn btn-primary">{{ t('auth.requestNewResetLink') }}</router-link>
        </template>
        <router-link v-else to="/login" class="btn btn-primary">{{ t('auth.signIn') }}</router-link>
      </div>
    </div>

    <form v-else class="ag-auth-step" @submit.prevent="handleSubmit">
      <div class="ag-auth-step ag-auth-stage">
        <div class="ag-form ag-auth-body">
          <!-- The address comes with the link and cannot change, so it is a line and not a field. -->
          <p class="ag-auth-line ag-auth-address"><span class="sr-only">{{ t('auth.emailLabel') }}: </span><BreakingText :text="email" /></p>
          <!-- For the browser's password manager: the new password belongs to this address. -->
          <input class="sr-only" type="email" autocomplete="username" :value="email" readonly tabindex="-1" aria-hidden="true" />
          <div>
            <label for="password" class="input-label">{{ t('auth.newPassword') }}</label>
            <div class="relative">
              <input
                id="password"
                v-model="formData.password"
                :type="showPassword ? 'text' : 'password'"
                required
                autofocus
                autocomplete="new-password"
                :disabled="isLoading"
                class="input pr-11"
                :class="{ 'input-error': errors.password }"
                :aria-invalid="errors.password ? true : undefined"
                :aria-describedby="errors.password ? 'password-error' : 'password-rule'"
              />
              <RevealButton v-model="showPassword" aria-controls="password" />
            </div>
            <p v-if="errors.password" id="password-error" class="input-error-text">{{ errors.password }}</p>
            <p v-else id="password-rule" class="ag-auth-aside">{{ t('auth.passwordHint') }}</p>
          </div>
          <div>
            <label for="confirmPassword" class="input-label">{{ t('auth.confirmPassword') }}</label>
            <div class="relative">
              <input
                id="confirmPassword"
                v-model="formData.confirmPassword"
                :type="showConfirmPassword ? 'text' : 'password'"
                required
                autocomplete="new-password"
                :disabled="isLoading"
                class="input pr-11"
                :class="{ 'input-error': errors.confirmPassword }"
                :aria-invalid="errors.confirmPassword ? true : undefined"
                :aria-describedby="errors.confirmPassword ? 'confirmPassword-error' : undefined"
              />
              <RevealButton v-model="showConfirmPassword" aria-controls="confirmPassword" :field="t('common.passwordConfirmation')" />
            </div>
            <p v-if="errors.confirmPassword" id="confirmPassword-error" class="input-error-text">{{ errors.confirmPassword }}</p>
          </div>
        </div>
        <div class="ag-floor" data-bleed>
          <router-link to="/login" class="btn btn-secondary">{{ t('auth.backToLogin') }}</router-link>
          <button type="submit" :disabled="isLoading" class="btn btn-primary">
            <Icon v-if="isLoading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ isLoading ? t('auth.resettingPassword') : t('auth.resetPassword') }}
          </button>
        </div>
      </div>
      <!-- Why the last try stopped: under the floor, so the button that was pressed does not move. -->
      <p v-if="errorMessage" role="alert" class="ag-auth-error">{{ errorMessage }}</p>
    </form>
  </AuthLayout>
</template>

<script setup lang="ts">
import BreakingText from '@/components/common/BreakingText.vue'
import RevealButton from '@/components/common/RevealButton.vue'
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import Sentences from '@/components/auth/Sentences.vue'
import { focusFirstFault } from '@/components/auth/fieldFaults'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores'
import { resetPassword } from '@/api/auth'
import { extractApiErrorCode } from '@/utils/apiError'

const { t } = useI18n()

// ==================== Router & Stores ====================

const route = useRoute()
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSuccess = ref<boolean>(false)
const errorMessage = ref<string>('')
const showPassword = ref<boolean>(false)
const showConfirmPassword = ref<boolean>(false)

// What the link in the message carries
const email = computed(() => (route.query.email as string) || '')
const token = computed(() => (route.query.token as string) || '')

const formData = reactive({
  password: '',
  confirmPassword: ''
})

const errors = reactive({
  password: '',
  confirmPassword: ''
})

// A link without its two values, or one the server no longer accepts
const isRefused = ref<boolean>(false)
const isInvalidLink = computed(() => isRefused.value || !email.value || !token.value)

const stepTitle = computed(() => {
  if (isInvalidLink.value) return t('auth.invalidResetLink')
  return isSuccess.value ? t('auth.passwordResetSuccess') : t('auth.resetPasswordTitle')
})

// ==================== Validation ====================

function validateForm(): boolean {
  errors.password = ''
  errors.confirmPassword = ''

  let isValid = true

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
    isValid = false
  }

  // Confirm password validation
  if (!formData.confirmPassword) {
    errors.confirmPassword = t('auth.confirmPasswordRequired')
    isValid = false
  } else if (formData.password !== formData.confirmPassword) {
    errors.confirmPassword = t('auth.passwordsDoNotMatch')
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

  isLoading.value = true

  try {
    await resetPassword({
      email: email.value,
      token: token.value,
      new_password: formData.password
    })

    isSuccess.value = true
  } catch (error: unknown) {
    // The link was used or ran out while the page stood open: the frame says so and offers a new one.
    if (extractApiErrorCode(error) === 'INVALID_RESET_TOKEN') {
      isRefused.value = true
      return
    }

    const err = error as { message?: string; response?: { data?: { detail?: string } } }
    if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.resetPasswordFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    isLoading.value = false
  }
}
</script>
