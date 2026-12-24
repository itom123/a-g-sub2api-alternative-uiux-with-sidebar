<template>
  <OtpDialog in-frame :label="t('profile.totp.loginTitle')" :busy="verifying" @cancel="emit('cancel')">
    <form class="ag-auth-step" @submit.prevent="submitAdministrator">
      <div class="ag-form ag-auth-body">
        <label v-if="requiresPassword" class="input-label ag-auth-solo">
          {{ t('auth.passwordLabel') }}
          <input required maxlength="256" v-model="password" type="password" autocomplete="current-password" class="input mt-2" :disabled="verifying" />
        </label>
        <OtpDigits ref="digits" class="ag-auth-solo" :disabled="verifying" @change="code = $event" />
        <p class="ag-auth-line" aria-live="polite">
          {{ verifying ? t('common.verifying') : t('profile.totp.loginHint') }}<br v-if="userEmailMasked" />{{ userEmailMasked }}
        </p>
      </div>
      <!-- Cancel without consuming the challenge. -->
      <div class="ag-floor" data-bleed>
        <button type="button" class="btn btn-secondary" :disabled="verifying" @click="emit('cancel')">{{ t('common.cancel') }}</button>
        <button v-if="requiresPassword" type="submit" class="btn btn-primary" :disabled="verifying || !password || code.length !== 6">
          {{ t('auth.signIn') }}
        </button>
      </div>
    </form>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDigits from './OtpDigits.vue'
import OtpDialog from './OtpDialog.vue'
import { ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'

const props = defineProps<{
  requiresPassword?: boolean
  tempToken: string
  userEmailMasked?: string
}>()

const emit = defineEmits<{
  verify: [code: string, password?: string]
  cancel: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

const password = ref('')
const verifying = ref(false)
const code = ref('')
const digits = ref<InstanceType<typeof OtpDigits> | null>(null)

watch(code, value => {
  if (!props.requiresPassword && value.length === 6 && !verifying.value) {
    emit('verify', value)
  }
})

defineExpose({
  setVerifying: (value: boolean) => { verifying.value = value },
  setError: (message: string) => {
    if (message) appStore.showError(message)
    code.value = ''
    nextTick(() => digits.value?.reset())
  }
})

function submitAdministrator() {
  if (props.requiresPassword && !verifying.value && password.value && /^[0-9]{6}$/.test(code.value)) {
    emit('verify', code.value, password.value)
  }
}
</script>
