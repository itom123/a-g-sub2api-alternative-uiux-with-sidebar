<template>
  <OtpDialog v-slot="{ titleId }" class="z-50" :busy="verifying" @cancel="emit('cancel')">
    <form data-term="> verify --2fa" class="ag-term-window ag-term-window-padded relative min-w-0 w-full max-w-md transform rounded-xl bg-white p-6 shadow-xl transition-all dark:bg-dark-800" @submit.prevent="submitAdministrator">
      <!-- Header -->
      <div class="mb-6 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900/30">
          <Icon name="shield" size="lg" class="text-primary-600 dark:text-primary-400" />
        </div>
        <h3 :id="titleId" class="mt-4 text-xl font-semibold text-gray-900 dark:text-white">
          {{ t('profile.totp.loginTitle') }}
        </h3>
        <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {{ t('profile.totp.loginHint') }}
        </p>
        <p v-if="userEmailMasked" class="mt-1 text-sm font-medium text-gray-700 dark:text-gray-300">
          {{ userEmailMasked }}
        </p>
      </div>

      <label v-if="requiresPassword" class="input-label mb-4 block">
        {{ t('auth.passwordLabel') }}
        <input required maxlength="256" v-model="password" type="password" autocomplete="current-password" class="input mt-2" :disabled="verifying" />
      </label>
      <!-- Code Input -->
      <div class="mb-6">
        <OtpDigits ref="digits" :disabled="verifying" @change="code = $event" />
        <!-- Loading indicator -->
        <div v-if="verifying" class="mt-3 flex items-center justify-center gap-2 text-sm text-gray-500">
          <Icon name="loading" size="sm" class="animate-spin text-primary-500" aria-hidden="true" />
          {{ t('common.verifying') }}
        </div>
      </div>

      <button v-if="requiresPassword" type="submit" class="btn btn-primary mb-2 w-full" :disabled="verifying || !password || code.length !== 6">
        {{ t('auth.signIn') }}
      </button>
      <!-- Cancel without consuming the challenge. -->
      <button
        type="button"
        class="btn btn-secondary w-full"
        :disabled="verifying"
        @click="$emit('cancel')"
      >
        {{ t('common.cancel') }}
      </button>
    </form>
  </OtpDialog>
</template>

<script setup lang="ts">
import OtpDigits from './OtpDigits.vue'
import OtpDialog from './OtpDialog.vue'
import Icon from '@/components/icons/Icon.vue'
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
