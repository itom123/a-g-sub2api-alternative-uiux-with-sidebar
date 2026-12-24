<template>
  <form class="ag-sections" @submit.prevent="handleChangePassword">
    <SetSection :title="t('auth.passwordLabel')">
      <div class="ag-wide">
        <label for="old_password" class="input-label">{{ t('profile.currentPassword') }}</label>
        <input id="old_password" v-model="form.old_password" type="password" required autocomplete="current-password" class="input" />
      </div>
      <div class="ag-wide">
        <label for="new_password" class="input-label">{{ t('profile.newPassword') }}</label>
        <input
          id="new_password"
          v-model="form.new_password"
          type="password"
          required
          autocomplete="new-password"
          class="input"
          :aria-invalid="faults.new_password ? true : undefined"
          :aria-describedby="faults.new_password ? 'new_password_error' : 'new_password_hint'"
          @input="faults.new_password = faults.confirm_password = ''"
        />
        <p v-if="faults.new_password" id="new_password_error" class="input-error-text">{{ faults.new_password }}</p>
        <p v-else id="new_password_hint" class="input-hint">{{ t('profile.passwordHint') }}</p>
      </div>
      <div class="ag-wide">
        <label for="confirm_password" class="input-label">{{ t('profile.confirmNewPassword') }}</label>
        <input
          id="confirm_password"
          v-model="form.confirm_password"
          type="password"
          required
          autocomplete="new-password"
          class="input"
          :aria-invalid="faults.confirm_password ? true : undefined"
          :aria-describedby="faults.confirm_password ? 'confirm_password_error' : undefined"
          @input="faults.confirm_password = ''"
        />
        <p v-if="faults.confirm_password" id="confirm_password_error" class="input-error-text">{{ faults.confirm_password }}</p>
      </div>
      <template #foot>
        <button type="submit" :disabled="loading" class="btn btn-secondary">
          {{ loading ? t('profile.changingPassword') : t('profile.changePasswordButton') }}
        </button>
      </template>
    </SetSection>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SetSection from '@/components/common/SetSection.vue'
import { focusFirstFault } from '@/components/auth/fieldFaults'
import { useAppStore } from '@/stores/app'
import { userAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const form = ref({
  old_password: '',
  new_password: '',
  confirm_password: ''
})
/** What is wrong with a field, said under it until it is typed in again. */
const faults = ref({ new_password: '', confirm_password: '' })

const handleChangePassword = async (event: Event) => {
  faults.value = {
    new_password: form.value.new_password.length < 8 ? t('profile.passwordTooShort') : '',
    confirm_password: form.value.new_password !== form.value.confirm_password ? t('profile.passwordsNotMatch') : '',
  }
  if (faults.value.new_password || faults.value.confirm_password) {
    focusFirstFault(event)
    return
  }

  loading.value = true
  try {
    await userAPI.changePassword(form.value.old_password, form.value.new_password)
    form.value = { old_password: '', new_password: '', confirm_password: '' }
    appStore.showSuccess(t('profile.passwordChangeSuccess'))
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t('profile.passwordChangeFailed')))
  } finally {
    loading.value = false
  }
}
</script>
