<template>
  <BaseDialog
    :show="show"
    :title="t('admin.users.bulkLimits.title')"
    width="normal"
    @close="emit('close')"
  >
    <form id="bulk-edit-user-limits-form" @submit.prevent="handleSubmit">
      <div class="ag-sections">
        <!-- Twin rooms: a limit is touched only when its switch is on; its field keeps its place either way. -->
        <SetSection :title="t('admin.users.bulkLimits.selectedCount', { count: selectedIds.length })" :level="4" bare>
          <div class="ag-rooms" data-stack>
            <BulkField
              v-model="enableConcurrency"
              :label="t('admin.users.columns.concurrency')"
              :switch-label="t('admin.users.bulkLimits.enableConcurrency')"
              control-id="bulk-concurrency-enabled"
              test="enable-concurrency"
            >
              <input
                id="bulk-concurrency" :aria-label="t('admin.users.columns.concurrency')"
                v-model="concurrencyValue"
                type="number"
                min="0"
                step="1"
                class="input"
                :disabled="!enableConcurrency"
                :placeholder="enableConcurrency ? t('admin.users.form.concurrencyPlaceholder') : '—'"
                data-test="concurrency-input"
              />
            </BulkField>
            <BulkField
              v-model="enableRPMLimit"
              :label="t('admin.users.form.rpmLimit')"
              :switch-label="t('admin.users.bulkLimits.enableRPMLimit')"
              control-id="bulk-rpm-limit-enabled"
              test="enable-rpm-limit"
            >
              <div>
                <input
                  id="bulk-rpm-limit" :aria-label="t('admin.users.form.rpmLimit')"
                  v-model="rpmLimitValue"
                  type="number"
                  min="0"
                  step="1"
                  class="input w-full"
                  :disabled="!enableRPMLimit"
                  :placeholder="enableRPMLimit ? t('admin.users.form.rpmLimitPlaceholder') : '—'"
                  data-test="rpm-limit-input"
                />
                <p v-if="parsedRPMLimit === 0" class="input-hint">
                  {{ t('admin.users.bulkLimits.unlimited') }}
                </p>
              </div>
            </BulkField>
          </div>
        </SetSection>
        <p v-if="hasInvalidValue" role="alert" class="ag-form-alert text-red-600 dark:text-red-400">
          {{ t('admin.users.bulkLimits.nonNegativeInteger') }}
        </p>
        <p v-if="selectionTooLarge" role="alert" class="ag-form-alert text-red-600 dark:text-red-400">
          {{ t('admin.users.bulkLimits.selectionLimit', { max: MAX_BATCH_USER_IDS }) }}
        </p>
      </div>
    </form>

    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="emit('close')">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="bulk-edit-user-limits-form"
          class="btn btn-primary"
          :disabled="!canSubmit"
          data-test="submit"
        >
          {{ submitting ? t('admin.users.bulkLimits.applying') : t('admin.users.bulkLimits.apply') }}
        </button>
      </div>
    </template>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </BaseDialog>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { BatchUpdateUserLimitsRequest } from '@/api/admin/users'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import BulkField from '@/components/admin/BulkField.vue'

const props = defineProps<{
  show: boolean
  selectedIds: number[]
}>()

const emit = defineEmits<{
  close: []
  success: [affected: number]
}>()

const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const appStore = useAppStore()
const enableConcurrency = ref(false)
const enableRPMLimit = ref(false)
const concurrencyValue = ref<string | number>('')
const rpmLimitValue = ref<string | number>('')
const submitting = ref(false)
const MAX_BATCH_USER_IDS = 500

const parseLimit = (value: string | number): number | null | undefined => {
  const trimmed = String(value).trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < 0) return null
  return parsed
}

const parsedConcurrency = computed(() =>
  enableConcurrency.value ? parseLimit(concurrencyValue.value) : undefined
)
const parsedRPMLimit = computed(() =>
  enableRPMLimit.value ? parseLimit(rpmLimitValue.value) : undefined
)
const hasInvalidValue = computed(() =>
  parsedConcurrency.value === null || parsedRPMLimit.value === null
)
const hasUpdate = computed(() =>
  (parsedConcurrency.value !== undefined && parsedConcurrency.value !== null)
  || (parsedRPMLimit.value !== undefined && parsedRPMLimit.value !== null)
)
const selectionTooLarge = computed(() => props.selectedIds.length > MAX_BATCH_USER_IDS)
const canSubmit = computed(() =>
  props.selectedIds.length > 0
  && !selectionTooLarge.value
  && hasUpdate.value
  && !hasInvalidValue.value
  && !submitting.value
)

const reset = () => {
  enableConcurrency.value = false
  enableRPMLimit.value = false
  concurrencyValue.value = ''
  rpmLimitValue.value = ''
  submitting.value = false
}

watch(
  () => props.show,
  (show) => {
    if (show) reset()
  }
)

const handleSubmit = async () => {
  if (!canSubmit.value) return

  const request: BatchUpdateUserLimitsRequest = {
    user_ids: [...props.selectedIds],
    all: false
  }
  const fields: string[] = []
  if (parsedConcurrency.value !== undefined && parsedConcurrency.value !== null) {
    request.concurrency = parsedConcurrency.value
    fields.push(
      t('admin.users.bulkLimits.concurrencyValue', { value: parsedConcurrency.value })
    )
  }
  if (parsedRPMLimit.value !== undefined && parsedRPMLimit.value !== null) {
    request.rpm_limit = parsedRPMLimit.value
    fields.push(
      parsedRPMLimit.value === 0
        ? t('admin.users.bulkLimits.rpmUnlimitedValue')
        : t('admin.users.bulkLimits.rpmValue', { value: parsedRPMLimit.value })
    )
  }

  if (!await confirmAction({
    title: t('admin.users.bulkLimits.title'),
    subject: fields.join(' · '),
    message: t('admin.users.bulkLimits.confirm', { count: request.user_ids.length }, request.user_ids.length),
    confirmText: t('admin.users.bulkLimits.apply')
  }) || !props.show) return

  submitting.value = true
  try {
    const result = await adminAPI.users.batchUpdateLimits(request)
    appStore.showSuccess(
      t('admin.users.bulkLimits.success', { count: result.affected })
    )
    emit('success', result.affected)
    emit('close')
  } catch (error: any) {
    appStore.showError(
      extractApiErrorMessage(error, t('admin.users.bulkLimits.failed'))
    )
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.ag-form-alert { margin: 0; padding: 12px var(--ag-u); text-align: center; }
</style>
