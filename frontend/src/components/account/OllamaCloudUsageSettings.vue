<template>
  <SetSection v-if="state?.eligible" bare :title="t('admin.accounts.ollamaCloud.title')" data-testid="ollama-cloud-usage-settings">
    <template #left>
      <span class="ag-title-word"><span :class="snapshot && snapshot.status !== 'ok' && 'badge badge-warning'">{{ state.configured ? statusLabel : t('admin.accounts.ollamaCloud.notConfigured') }}</span></span>
    </template>
    <template #right>
      <button
        v-if="state.configured"
        type="button"
        class="btn btn-secondary"
        :disabled="refreshing"
        :aria-label="t('admin.accounts.ollamaCloud.refreshNow')"
        :title="t('admin.accounts.ollamaCloud.refreshNow')"
        data-testid="ollama-cloud-refresh"
        @click="refreshUsage"
      >
        <Icon name="refresh" size="md" :class="{ 'animate-spin': refreshing }" />
      </button>
    </template>

    <div v-if="loading" class="ag-room-state" role="status" :aria-label="t('common.loading')"><Icon name="refresh" size="md" class="animate-spin" /></div>
    <div v-else class="ag-sections">
      <div v-if="snapshot" class="ag-sections" data-testid="ollama-cloud-usage-details">
        <dl class="ag-figures ag-rooms" data-pair :style="{ '--ag-rooms': figures.length }">
          <div v-for="figure in figures" :key="figure.label">
            <dt>{{ figure.label }}</dt>
            <dd>{{ figure.value }}</dd>
            <dd v-if="figure.note" class="ag-figure-note">{{ figure.note }}</dd>
          </div>
        </dl>
        <p v-if="modelSummary !== '-'" class="usage-line">{{ modelSummary }}</p>
        <p v-if="snapshot.last_error" class="usage-line"><span class="badge badge-warning">{{ t(`admin.accounts.ollamaCloud.errors.${snapshot.last_error}`, snapshot.last_error) }}</span></p>
      </div>

      <div class="ag-form">
        <div class="ag-wide">
          <label class="input-label" for="ollama-cloud-session">{{ t('admin.accounts.ollamaCloud.sessionLabel') }}</label>
          <textarea
            id="ollama-cloud-session"
            v-model="session"
            rows="2"
            class="input"
            autocomplete="new-password"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore="true"
            :placeholder="t('admin.accounts.ollamaCloud.sessionPlaceholder')"
          />
          <p v-if="!state.encryption_key_configured" class="input-hint" data-keep><span class="badge badge-warning">{{ t('admin.accounts.ollamaCloud.encryptionKeyRequired') }}</span></p>
          <p v-else class="input-hint">{{ t('admin.accounts.ollamaCloud.writeOnlyHint') }} {{ t('admin.accounts.ollamaCloud.sessionSecurityHint') }}</p>
        </div>
        <template v-if="state.configured">
          <SettingRow v-if="snapshot" :label="t('admin.accounts.ollamaCloud.updatedAt')"><span class="usage-value">{{ formatDate(snapshot.fetched_at || snapshot.last_attempt_at) }}</span></SettingRow>
          <SettingRow
            :class="{ 'ag-wide': !snapshot }"
            :label="t('admin.accounts.ollamaCloud.autoRefresh')"
            :hint="t('admin.accounts.ollamaCloud.autoRefreshHint')"
            :control-id="`${fieldId}-switch-state-auto-refresh-enabled`"
          >
            <Toggle
              :id="`${fieldId}-switch-state-auto-refresh-enabled`"
              compact
              :aria-label="t('admin.accounts.ollamaCloud.autoRefresh')"
              :model-value="state.auto_refresh_enabled"
              :disabled="saving"
              data-testid="ollama-cloud-auto-refresh"
              @update:model-value="setAutoRefresh"
            />
          </SettingRow>
        </template>
      </div>

      <div class="ag-floor">
        <button v-if="state.configured" type="button" class="btn btn-secondary" :disabled="saving" data-testid="ollama-cloud-session-delete" @click="showDeleteConfirm = true">
          {{ t('admin.accounts.ollamaCloud.deleteSession') }}
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="saving || !session.trim() || !state.encryption_key_configured"
          data-testid="ollama-cloud-session-save"
          @click="saveSession"
        >
          {{ t('admin.accounts.ollamaCloud.saveSession') }}
        </button>
      </div>
    </div>

    <ConfirmDialog
      :show="showDeleteConfirm"
      :title="t('admin.accounts.ollamaCloud.deleteSession')"
      :message="t('admin.accounts.ollamaCloud.deleteConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="deleteSession"
      @cancel="showDeleteConfirm = false"
    />
  </SetSection>
</template>

<script setup lang="ts">
import { useId, computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage, extractI18nErrorMessage } from '@/utils/apiError'
import type { Account, OllamaCloudUsageState, OllamaCloudUsageWindow } from '@/types'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatCny } from '@/utils/currency'
import { formatDateTimeToMinute } from '@/utils/format'

const fieldId = useId()

const props = defineProps<{ account: Account }>()
const emit = defineEmits<{ updated: [state: OllamaCloudUsageState] }>()
const { t } = useI18n()
const appStore = useAppStore()
const state = ref<OllamaCloudUsageState | null>(props.account.ollama_cloud_usage ?? null)
const session = ref('')
const loading = ref(false)
const saving = ref(false)
const refreshing = ref(false)
const showDeleteConfirm = ref(false)
const snapshot = computed(() => state.value?.snapshot)
const balanceLabel = computed(() => {
  const value = snapshot.value?.data?.balance
  const usd = value?.match(/^\$\s*(-?\d+(?:\.\d+)?)$/)
  return usd ? formatCny(Number(usd[1])) : value || '-'
})
const statusLabel = computed(() => {
  if (!snapshot.value) return t('admin.accounts.ollamaCloud.notRefreshed')
  if (snapshot.value.status === 'unauthorized') return t('admin.accounts.ollamaCloud.unauthorized')
  if (snapshot.value.status === 'failed') return t('admin.accounts.ollamaCloud.failed')
  return t('admin.accounts.ollamaCloud.ok')
})
const modelSummary = computed(() => snapshot.value?.data?.models?.map(model => {
  const window = model.window === 'five_hour'
    ? t('admin.accounts.ollamaCloud.fiveHourShort')
    : t('admin.accounts.ollamaCloud.sevenDayShort')
  return `${window} ${model.model}: ${model.requests}`
}).join(', ') || '-')

const formatPercent = (value?: number) => typeof value === 'number' && Number.isFinite(value)
  ? `${value.toFixed(value % 1 ? 1 : 0)}%`
  : '—'
const formatDate = (value?: string) => {
  if (!value) return '—'
  return Number.isNaN(new Date(value).getTime()) ? value : formatDateTimeToMinute(value)
}
const windowFigure = (label: string, window?: OllamaCloudUsageWindow) => ({
  label,
  value: window ? formatPercent(window.used_percent) : '—',
  note: window?.reset_at ? formatDate(window.reset_at) : window?.reset_text ?? ''
})
// Plan and balance always; the two rolling windows only where the plan has them.
const figures = computed(() => [
  { label: t('admin.accounts.ollamaCloud.plan'), value: snapshot.value?.data?.plan || '—', note: '' },
  ...(state.value?.mode === 'ollama_credits' ? [] : [
    windowFigure(t('admin.accounts.ollamaCloud.fiveHour'), snapshot.value?.data?.five_hour),
    windowFigure(t('admin.accounts.ollamaCloud.sevenDay'), snapshot.value?.data?.seven_day)
  ]),
  { label: t('admin.accounts.ollamaCloud.balance'), value: balanceLabel.value === '-' ? '—' : balanceLabel.value, note: '' }
])

const applyState = (next: OllamaCloudUsageState) => {
  state.value = next
  emit('updated', next)
}

const load = async () => {
  loading.value = true
  try {
    applyState(await adminAPI.accounts.getOllamaCloudUsage(props.account.id))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.ollamaCloud.loadFailed')))
  } finally {
    loading.value = false
  }
}

const saveSession = async () => {
  if (!session.value.trim()) return
  saving.value = true
  try {
    applyState(await adminAPI.accounts.saveOllamaCloudUsageSession(props.account.id, session.value))
    session.value = ''
    appStore.showSuccess(t('admin.accounts.ollamaCloud.sessionSaved'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.ollamaCloud.sessionSaveFailed')))
  } finally {
    saving.value = false
  }
}

const deleteSession = async () => {
  saving.value = true
  showDeleteConfirm.value = false
  try {
    applyState(await adminAPI.accounts.deleteOllamaCloudUsageSession(props.account.id))
    session.value = ''
    appStore.showSuccess(t('admin.accounts.ollamaCloud.sessionDeleted'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.ollamaCloud.sessionDeleteFailed')))
  } finally {
    saving.value = false
  }
}

const setAutoRefresh = async (enabled: boolean) => {
  saving.value = true
  try {
    applyState(await adminAPI.accounts.setOllamaCloudUsageAutoRefresh(props.account.id, enabled))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.ollamaCloud.autoRefreshFailed')))
  } finally {
    saving.value = false
  }
}

const refreshUsage = async () => {
  refreshing.value = true
  try {
    applyState(await adminAPI.accounts.refreshOllamaCloudUsage(props.account.id))
    appStore.showSuccess(t('admin.accounts.ollamaCloud.refreshSuccess'))
  } catch (error) {
    appStore.showError(extractI18nErrorMessage(
      error,
      t,
      'admin.accounts.ollamaCloud.errors',
      t('admin.accounts.ollamaCloud.refreshFailed')
    ))
  } finally {
    refreshing.value = false
  }
}

watch(() => props.account.id, () => {
  state.value = props.account.ollama_cloud_usage ?? null
  session.value = ''
  if (!state.value) void load()
})

onMounted(() => {
  if (!state.value) void load()
})
</script>

<style scoped>
.usage-line { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.usage-value { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
