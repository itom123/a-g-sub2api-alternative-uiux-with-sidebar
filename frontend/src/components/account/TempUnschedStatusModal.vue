<template>
  <!-- How long still and until when; when it began and on what; which rule said so; then the words the provider used. In
       pairs, so that every fact stands on one line beside its twin. -->
  <BaseDialog :show="show" :title="t('admin.accounts.tempUnschedulable.statusTitle')" width="normal" @close="handleClose">
    <div class="ag-sections">
      <div v-if="loading" class="ag-pause-state"><LoadingSpinner size="lg" /></div>
      <p v-else-if="!isActive" class="ag-pause-state">{{ t('admin.accounts.tempUnschedulable.notActive') }}</p>
      <SetSection v-else :title="account?.name || '—'" bare>
        <dl class="ag-figures ag-rooms" data-stack style="--ag-rooms: 2">
          <div><dt>{{ t('admin.accounts.tempUnschedulable.remaining') }}</dt><dd>{{ remainingText }}</dd></div>
          <div><dt>{{ t('admin.accounts.tempUnschedulable.until') }}</dt><dd>{{ untilText }}</dd></div>
          <div><dt>{{ t('admin.accounts.tempUnschedulable.triggeredAt') }}</dt><dd>{{ triggeredAtText }}</dd></div>
          <div><dt>{{ t('admin.accounts.tempUnschedulable.errorCode') }}</dt><dd>{{ state?.status_code || '—' }}</dd></div>
          <div><dt>{{ t('admin.accounts.tempUnschedulable.matchedKeyword') }}</dt><dd>{{ state?.matched_keyword || '—' }}</dd></div>
          <div><dt>{{ t('admin.accounts.tempUnschedulable.ruleOrder') }}</dt><dd>{{ ruleIndexDisplay }}</dd></div>
        </dl>
        <div v-if="state?.error_message || hasThresholdEvidence" class="ag-pause-why">
          <p v-if="state?.error_message" :title="t('admin.accounts.tempUnschedulable.errorMessage')">{{ state.error_message }}</p>
          <p v-if="hasThresholdEvidence" data-testid="temp-unsched-trigger-evidence">{{ triggerEvidenceText }}</p>
        </div>
      </SetSection>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">{{ t('common.close') }}</button>
      <button type="button" class="btn btn-primary" :disabled="!isActive || resetting" :title="t('admin.accounts.recoverStateHint')" @click="handleReset">
        <Icon v-if="resetting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('admin.accounts.recoverState') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { Account, TempUnschedulableStatus } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{
  show: boolean
  account: Account | null
}>()

const emit = defineEmits<{
  close: []
  reset: [account: Account]
}>()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const resetting = ref(false)
const status = ref<TempUnschedulableStatus | null>(null)
let requestVersion = 0

const state = computed(() => status.value?.state || null)

const isActive = computed(() => {
  if (!status.value?.active || !state.value) return false
  return state.value.until_unix * 1000 > Date.now()
})

const ruleIndexDisplay = computed(() => {
  if (!state.value || !state.value.matched_keyword || state.value.rule_index < 0) return '—'
  return state.value.rule_index + 1
})

const hasThresholdEvidence = computed(() => (state.value?.trigger_count || 0) > 1)

const triggerEvidenceText = computed(() => {
  const count = state.value?.trigger_count || 0
  const threshold = state.value?.trigger_threshold || 0
  const minutes = state.value?.trigger_window_minutes || 0
  if (threshold > 0 && minutes > 0) {
    return t('admin.accounts.tempUnschedulable.multipleErrorTrigger', { count, threshold, minutes })
  }
  if (threshold > 0) {
    return t('admin.accounts.tempUnschedulable.multipleErrorTriggerNoWindow', { count, threshold })
  }
  if (minutes > 0) {
    return t('admin.accounts.tempUnschedulable.multipleErrorCountInWindow', { count, minutes })
  }
  return t('admin.accounts.tempUnschedulable.multipleErrorCount', { count })
})

const triggeredAtText = computed(() => {
  if (!state.value?.triggered_at_unix) return '—'
  return formatDateTime(new Date(state.value.triggered_at_unix * 1000))
})

const untilText = computed(() => {
  if (!state.value?.until_unix) return '—'
  return formatDateTime(new Date(state.value.until_unix * 1000))
})

const remainingText = computed(() => {
  if (!state.value) return '—'
  const remainingMs = state.value.until_unix * 1000 - Date.now()
  if (remainingMs <= 0) {
    return t('admin.accounts.tempUnschedulable.expired')
  }
  const minutes = Math.ceil(remainingMs / 60000)
  if (minutes < 60) {
    return t('admin.accounts.tempUnschedulable.remainingMinutes', { minutes })
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (rest === 0) {
    return t('admin.accounts.tempUnschedulable.remainingHours', { hours })
  }
  return t('admin.accounts.tempUnschedulable.remainingHoursMinutes', { hours, minutes: rest })
})

const loadStatus = async () => {
  if (!props.account) return
  const version = ++requestVersion
  status.value = null
  loading.value = true
  try {
    const result = await adminAPI.accounts.getTempUnschedulableStatus(props.account.id)
    if (version === requestVersion) status.value = result
  } catch (error: any) {
    if (version !== requestVersion) return
    appStore.showError(error?.message || t('admin.accounts.tempUnschedulable.failedToLoad'))
    status.value = null
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

const handleClose = () => {
  emit('close')
}

const handleReset = async () => {
  if (!props.account) return
  resetting.value = true
  try {
    const updated = await adminAPI.accounts.recoverState(props.account.id)
    appStore.showSuccess(t('admin.accounts.recoverStateSuccess'))
    emit('reset', updated)
    handleClose()
  } catch (error: any) {
    appStore.showError(error?.message || t('admin.accounts.recoverStateFailed'))
  } finally {
    resetting.value = false
  }
}

watch(
  () => [props.show, props.account?.id],
  ([visible], _, onCleanup) => {
    onCleanup(() => { requestVersion++ })
    if (visible && props.account) {
      loadStatus()
      return
    }
    status.value = null
  }
)
</script>

<style scoped>
.ag-pause-state { display: grid; place-items: center; min-height: 192px; margin: 0; padding: var(--ag-pad-room); text-align: center; }
:root body .ag-figures dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-pause-why { display: grid; gap: var(--ag-space-03); padding: var(--ag-space-05) var(--ag-pad-room); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.ag-pause-why > p { margin: 0; }
</style>
