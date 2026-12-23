<template>
  <div class="card">
    <div class="border-b border-gray-100 px-6 py-4 dark:border-dark-700">
      <h2 class="text-lg font-medium text-gray-900 dark:text-white">
        {{ t('profile.totp.title') }}
      </h2>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {{ t('profile.totp.description') }}
      </p>
    </div>
    <div class="px-6 py-6">
      <!-- Loading state -->
      <div v-if="loading" class="flex items-center justify-center py-8">
        <LoadingSpinner size="xl" />
      </div>

      <div v-else-if="!status" role="alert" class="flex flex-wrap items-center justify-between gap-3">
        <p>{{ t('profile.totp.loadFailed') }}</p>
        <button type="button" class="btn btn-secondary" @click="loadStatus">
          {{ t('common.refresh') }}
        </button>
      </div>
      <div v-else-if="!status.feature_enabled" class="flex items-start gap-3">
        <Icon name="exclamationTriangle" size="lg" class="shrink-0 text-gray-400" />
        <div class="min-w-0">
          <p class="font-medium text-gray-700 dark:text-gray-300">
            {{ t('profile.totp.featureDisabled') }}
          </p>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            {{ t('profile.totp.featureDisabledHint') }}
          </p>
        </div>
      </div>
      <div v-else class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <Icon name="shield" size="lg" class="shrink-0" :class="status.enabled ? 'text-green-600 dark:text-green-400' : 'text-gray-400'" />
          <div class="min-w-0">
            <p class="font-medium text-gray-900 dark:text-white">
              {{ status.enabled ? t('profile.totp.enabled') : t('profile.totp.notEnabled') }}
            </p>
            <p v-if="status.enabled && status.enabled_at" class="text-sm text-gray-500 dark:text-gray-400">
              {{ t('profile.totp.enabledAt') }}
              {{ formatDateTimeToMinute(new Date(status.enabled_at * 1000), locale) }}
            </p>
            <p v-else-if="!status.enabled" class="text-sm text-gray-500 dark:text-gray-400">
              {{ t('profile.totp.notEnabledHint') }}
            </p>
          </div>
        </div>
        <button
          v-if="status.enabled"
          type="button"
          class="btn btn-outline-danger"
          @click="showDisableDialog = true"
        >
          {{ t('profile.totp.disable') }}
        </button>
        <button v-else type="button" class="btn btn-primary" @click="showSetupModal = true">
          {{ t('profile.totp.enable') }}
        </button>
      </div>
    </div>

    <!-- Setup Modal -->
    <TotpSetupModal
      v-if="showSetupModal"
      @close="showSetupModal = false"
      @success="handleSetupSuccess"
    />

    <!-- Disable Dialog -->
    <TotpDisableDialog
      v-if="showDisableDialog"
      @close="showDisableDialog = false"
      @success="handleDisableSuccess"
    />
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { totpAPI } from '@/api'
import { formatDateTimeToMinute } from '@/utils/format'
import type { TotpStatus } from '@/types'
import TotpSetupModal from './TotpSetupModal.vue'
import TotpDisableDialog from './TotpDisableDialog.vue'

const { t, locale } = useI18n()

const loading = ref(true)
const status = ref<TotpStatus | null>(null)
const showSetupModal = ref(false)
const showDisableDialog = ref(false)

const loadStatus = async () => {
  loading.value = true
  try {
    status.value = await totpAPI.getStatus()
  } catch {
    status.value = null
  } finally {
    loading.value = false
  }
}

const handleSetupSuccess = () => {
  showSetupModal.value = false
  loadStatus()
}

const handleDisableSuccess = () => {
  showDisableDialog.value = false
  loadStatus()
}

onMounted(() => {
  loadStatus()
})
</script>
