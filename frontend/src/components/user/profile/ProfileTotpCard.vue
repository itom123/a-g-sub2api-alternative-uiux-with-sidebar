<template>
  <SetSection :title="t('profile.totp.title')" bare>
    <div class="ag-room profile-state">
      <LoadingSpinner v-if="loading" size="xl" />
      <p v-else-if="!status" role="alert">{{ t('profile.totp.loadFailed') }}</p>
      <p v-else-if="!status.feature_enabled">{{ t('profile.totp.featureDisabledHint') }}</p>
      <template v-else>
        <span :class="['badge', status.enabled ? 'badge-success' : 'badge-gray']">
          {{ status.enabled ? t('profile.totp.enabled') : t('profile.totp.notEnabled') }}
        </span>
        <time v-if="status.enabled && status.enabled_at" class="account-caption" :datetime="new Date(status.enabled_at * 1000).toISOString()" :title="formatDateTimeToMinute(new Date(status.enabled_at * 1000), locale)">
          {{ t('profile.totp.enabledAt', { date: formatDateOnly(new Date(status.enabled_at * 1000)) }) }}
        </time>
        <!-- What it will ask for at every sign-in is said before it is switched on, and nowhere else. -->
        <p v-else-if="!status.enabled" class="account-caption">{{ t('profile.totp.description') }}</p>
      </template>
    </div>

    <template v-if="!loading && (!status || status.feature_enabled)" #foot>
      <button v-if="!status" type="button" class="btn btn-secondary" @click="loadStatus">{{ t('accountInsights.common.retry') }}</button>
      <button v-else-if="status.enabled" type="button" class="btn btn-secondary" aria-haspopup="dialog" @click="showDisableDialog = true">
        {{ t('profile.totp.disable') }}
      </button>
      <button v-else type="button" class="btn btn-secondary" aria-haspopup="dialog" @click="showSetupModal = true">
        {{ t('profile.totp.enable') }}
      </button>
    </template>
  </SetSection>

  <TotpSetupModal v-if="showSetupModal" @close="showSetupModal = false" @success="handleSetupSuccess" />
  <TotpDisableDialog v-if="showDisableDialog" @close="showDisableDialog = false" @success="handleDisableSuccess" />
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { totpAPI } from '@/api'
import { formatDateOnly, formatDateTimeToMinute } from '@/utils/format'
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

<style scoped>
.profile-state { gap: 4px; height: 100%; min-height: calc(var(--ag-u) * 6); text-wrap: balance; }
</style>
