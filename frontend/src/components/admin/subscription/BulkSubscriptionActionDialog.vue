<template>
  <BaseDialog
    :show="show"
    :title="t(`admin.subscriptions.bulk.${currentAction}`)"
    width="normal"
    :close-on-escape="canClose"
    :show-close-button="canClose"
    @close="handleClose"
  >
    <form id="bulk-subscription-action-form" novalidate @submit.prevent="submit">
      <div class="ag-sections">
        <SetSection :title="t('admin.subscriptions.bulk.confirmTargets', { count: targets.length })" :level="4" bare>
          <ul class="ag-bulk-targets">
            <li v-for="subscription in targets" :key="subscription.id">
              <span :title="`${subscription.email || ''} #${subscription.id}`.trim()">{{ subscription.email || `#${subscription.id}` }}</span>
              <span :title="subscription.group">{{ subscription.group || t('admin.subscriptions.bulk.groupFallback', { id: subscription.groupId }) }}</span>
            </li>
          </ul>
        </SetSection>

        <fieldset v-if="!result" :disabled="parametersLocked">
          <div v-if="currentAction === 'extend'" class="ag-form">
            <div class="ag-wide">
              <label for="bulk-subscription-days" class="input-label">
                {{ t('admin.subscriptions.form.adjustDays') }}
              </label>
              <input
                id="bulk-subscription-days"
                v-model.number="days"
                type="number"
                min="-36500"
                max="36500"
                step="1"
                class="input"
                :disabled="parametersLocked"
                :placeholder="t('admin.subscriptions.adjustDaysPlaceholder')"
                aria-describedby="bulk-subscription-days-hint"
              />
              <p v-if="daysError && !parametersLocked" id="bulk-subscription-days-hint" role="alert" class="input-hint text-red-600 dark:text-red-400">{{ daysError }}</p>
              <p v-else id="bulk-subscription-days-hint" class="input-hint">{{ t('admin.subscriptions.bulk.extendHint') }}</p>
            </div>
          </div>
          <p v-else class="ag-bulk-note">{{ t(currentAction === 'reset_quota' ? 'admin.subscriptions.bulk.resetHint' : `admin.subscriptions.bulk.${currentAction}Hint`) }}</p>
        </fieldset>

        <p v-if="targetsError && !parametersLocked" role="alert" class="ag-bulk-note"><span class="badge badge-danger">{{ targetsError }}</span></p>

        <div v-if="requestError" role="alert" class="ag-bulk-note">
          <span class="badge badge-danger">{{ requestError }}</span>
          <p v-if="pendingOperation">{{ t('admin.subscriptions.bulk.retryHint') }}</p>
        </div>

        <SetSection v-if="result" :title="t('admin.subscriptions.bulk.result', { success: result.success_count, failed: result.failed_count })" :level="4" bare aria-live="polite">
          <ul v-if="failedResults.length" class="ag-bulk-targets ag-bulk-failures">
            <li v-for="item in failedResults" :key="item.subscription_id">
              <span :title="failedTargetLabel(item.subscription_id)">{{ failedTargetLabel(item.subscription_id) }}</span>
              <span class="badge badge-danger">{{ item.error || t('admin.subscriptions.bulk.itemFailed') }}</span>
            </li>
          </ul>
        </SetSection>
      </div>
    </form>

    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" :disabled="!canClose" @click="handleClose">
          {{ result ? t('common.close') : t('common.cancel') }}
        </button>
        <button
          v-if="!result"
          type="submit"
          form="bulk-subscription-action-form"
          :class="['btn', currentAction === 'revoke' ? 'btn-danger' : 'btn-primary']"
          :disabled="submitting || (!pendingOperation && !!validationError)"
        >
          {{ submitting ? t('common.processing') : pendingOperation ? t('admin.subscriptions.bulk.retry') : t(ACTS[currentAction]) }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { SubscriptionBulkAction, SubscriptionBulkActionRequest, SubscriptionBulkActionResult } from '@/api/admin/subscriptions'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { UserSubscription } from '@/types'
import { weeklySubscriptionQuotaReset } from '@/utils/subscriptionDisplay'
import { completeBulkSubscriptionOperation, prepareBulkSubscriptionOperation, type BulkSubscriptionOperation } from './bulkSubscriptionOperation'

const props = defineProps<{
  show: boolean
  action: SubscriptionBulkAction
  subscriptions: UserSubscription[]
}>()

const emit = defineEmits<{
  close: []
  completed: [result: SubscriptionBulkActionResult]
}>()

const { t } = useI18n()
const days = ref<number | string>(30)
const submitting = ref(false)
const requestError = ref('')
const result = shallowRef<SubscriptionBulkActionResult | null>(null)
const pendingOperation = shallowRef<BulkSubscriptionOperation | null>(null)
const targets = ref<{ id: number; email?: string; group?: string; groupId: number }[]>([])
const submittedAction = ref<SubscriptionBulkAction | null>(null)

const currentAction = computed(() => submittedAction.value ?? props.action)
/** The button names what it does, in the word of the row's own action. */
const ACTS: Record<SubscriptionBulkAction, string> = {
  extend: 'admin.subscriptions.adjust',
  reset_quota: 'admin.subscriptions.resetQuota',
  revoke: 'admin.subscriptions.revoke',
  restore: 'admin.subscriptions.restore'
}
const parametersLocked = computed(() => submitting.value || !!pendingOperation.value || !!result.value)
const canClose = computed(() => !submitting.value)
const failedResults = computed(() => result.value?.results.filter(item => !item.success) ?? [])
const targetsError = computed(() => {
  if (targets.value.length === 0) return t('admin.subscriptions.bulk.selectionRequired')
  if (targets.value.length > 100) return t('admin.subscriptions.bulk.selectionLimit')
  return ''
})
const daysError = computed(() => {
  if (currentAction.value !== 'extend') return ''
  const value = Number(days.value)
  return !Number.isInteger(value) || value === 0 || Math.abs(value) > 36500 ? t('admin.subscriptions.bulk.invalidDays') : ''
})
const validationError = computed(() => targetsError.value || daysError.value)

watch(() => props.subscriptions, subscriptions => {
  if (parametersLocked.value) return
  targets.value = subscriptions.map(subscription => ({
    id: subscription.id,
    email: subscription.user?.email,
    group: subscription.group?.name,
    groupId: subscription.group_id
  }))
}, { immediate: true })

function handleClose() {
  if (canClose.value) emit('close')
}

function failedTargetLabel(id: number) {
  const target = targets.value.find(item => item.id === id)
  return target?.email ? `${target.email} · #${id}` : `#${id}`
}

async function submit() {
  if (submitting.value || result.value) return
  if (!pendingOperation.value) {
    if (validationError.value) return
    const request: SubscriptionBulkActionRequest = {
      subscription_ids: targets.value.map(subscription => subscription.id),
      action: props.action
    }
    if (request.action === 'extend') request.days = Number(days.value)
    if (request.action === 'reset_quota') Object.assign(request, weeklySubscriptionQuotaReset())
    pendingOperation.value = prepareBulkSubscriptionOperation(request)
    submittedAction.value = request.action
  }

  const operation = pendingOperation.value
  submitting.value = true
  requestError.value = ''
  try {
    result.value = await adminAPI.subscriptions.bulkAction(operation.request, operation.key)
    completeBulkSubscriptionOperation(operation)
    pendingOperation.value = null
    emit('completed', result.value)
  } catch (error: unknown) {
    const failure = error as { status?: number; message?: string; response?: { status?: number; data?: { message?: string } } }
    requestError.value = failure?.message || failure?.response?.data?.message || t('admin.subscriptions.bulk.requestFailed')
    const status = failure?.status ?? failure?.response?.status
    // A timeout, server error or in-progress conflict may arrive after writes.
    // Retry the frozen payload and key until a definitive result is available.
    if (!operation.outcomeUncertain && status && status >= 400 && status < 500 && status !== 408 && status !== 409) {
      completeBulkSubscriptionOperation(operation)
      pendingOperation.value = null
      submittedAction.value = null
    } else {
      operation.outcomeUncertain = true
    }
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
/* Who at the left wall, which plan at the right, one line each; six rows, then the list scrolls. */
.ag-bulk-targets { max-height: 240px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
.ag-bulk-targets > li { display: grid; grid-template-columns: minmax(0, 1fr) fit-content(40%); align-items: center; gap: var(--ag-u); height: var(--ag-control); padding: 0 calc(var(--ag-u) * 1.5); box-sizing: border-box; }
.ag-bulk-targets > li > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-bulk-targets > li + li { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ag-bulk-targets > li > :last-child:not(#ag) { justify-self: end; max-width: 100%; text-align: right; }
/* Why one failed is read in full. */
.ag-bulk-failures > li { height: auto; min-height: var(--ag-control); padding-block: 8px; }
:root body .ag-bulk-failures > li > :last-child:not(#ag):not(#ag) { white-space: normal; }
@media (max-width: 639px) {
  .ag-bulk-failures > li { grid-template-columns: minmax(0, 1fr); gap: 0; }
  :root body .ag-bulk-failures > li > :last-child:not(#ag):not(#ag) { justify-self: start; text-align: left; }
}
.ag-bulk-note { margin: 0; padding: var(--ag-u) calc(var(--ag-u) * 1.5); text-align: center; text-wrap: balance; }
.ag-bulk-note > p { margin: 8px 0 0; }
</style>
