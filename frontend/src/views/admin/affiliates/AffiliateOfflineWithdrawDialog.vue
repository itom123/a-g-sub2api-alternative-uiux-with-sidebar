<template>
  <BaseDialog
    :show="show"
    :title="t('admin.affiliates.withdraw.title')"
    width="normal"
    @close="handleClose"
  >
    <form @submit.prevent="submit">
      <div class="ag-sections">
        <div class="ag-form">
          <!-- The same field finds a person here as everywhere: the matches hang over the form, the choice stands in the field. -->
          <AdminSearchField
            :id="`${fieldId}-user`"
            class="ag-wide"
            test-prefix="withdraw-user"
            :model-value="selectedUser?.id"
            :label="t('admin.affiliates.withdraw.user')"
            :placeholder="t('admin.affiliates.withdraw.userPlaceholder')"
            :clear-label="t('admin.affiliates.withdraw.changeUser')"
            :empty-label="t('admin.affiliates.withdraw.noUserFound')"
            :search="findUsers"
            :disabled="submitting || outcomeUncertain"
            clear-on-edit
            @change="chooseUser"
          />

          <SettingRow class="ag-wide" :label="t('admin.affiliates.withdraw.availableQuota')" :hint="t('admin.affiliates.withdraw.frozenHint')">
            <LoadingSpinner v-if="overviewLoading" size="sm" />
            <strong v-else data-test="withdraw-available-quota">{{ selectedUser ? `¥${formatPreciseAmount(availableQuota)}` : '—' }}</strong>
          </SettingRow>

          <div class="ag-wide">
            <!-- What is wrong with the amount stands on the line of its name, so the dialog keeps its size. -->
            <div class="withdraw-amount-line">
              <label :for="`${fieldId}-amount`" class="input-label">{{ t('admin.affiliates.withdraw.amount') }}</label>
              <p v-if="amountError" class="input-error-text" role="alert" data-test="withdraw-amount-error">{{ amountError }}</p>
            </div>
            <MoneyField
              :id="`${fieldId}-amount`"
              v-model="amount"
              min="0"
              step="any"
              inputmode="decimal"
              :disabled="!selectedUser || overviewLoading || submitting || outcomeUncertain"
              data-test="withdraw-amount"
            >
              <button
                type="button"
                :disabled="!selectedUser || overviewLoading || submitting || outcomeUncertain || availableQuota <= 0"
                data-test="withdraw-fill-all"
                @click="fillAll"
              >
                {{ t('admin.affiliates.withdraw.fillAll') }}
              </button>
            </MoneyField>
          </div>
        </div>
      </div>
    </form>

    <!-- What it does cannot be undone, so it is said right above the two answers. -->
    <template #footer>
      <p v-if="outcomeUncertain" role="status" data-test="withdraw-uncertain-hint">
        <span v-for="line in t('admin.affiliates.withdraw.uncertainHint').split('\n')" :key="line" class="withdraw-line">{{ line }}</span>
      </p>
      <p>
        <span v-for="line in t('admin.affiliates.withdraw.warning').split('\n')" :key="line" class="withdraw-line">{{ line }}</span>
      </p>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="handleClose">
        {{ t('common.cancel') }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="!canSubmit"
        data-test="withdraw-submit"
        @click="submit"
      >
        {{ submitting ? t('admin.affiliates.withdraw.submitting') : t('admin.affiliates.withdraw.submit') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useId, computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import AdminSearchField, { type AdminSuggestion } from '@/components/admin/AdminSearchField.vue'
import MoneyField from '@/components/admin/MoneyField.vue'
import { useAppStore } from '@/stores/app'
import { affiliatesAPI, type AffiliateWithdrawResult } from '@/api/admin/affiliates'
import { extractApiErrorCode, extractI18nErrorMessage } from '@/utils/apiError'
import { cnyPreciseNumber } from '@/utils/currency'
import {
  completeAffiliateWithdrawOperation,
  prepareAffiliateWithdrawOperation,
  type AffiliateWithdrawOperation,
} from './affiliateWithdrawOperation'

const fieldId = useId()

const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  close: []
  success: [result: AffiliateWithdrawResult]
}>()

// 返利额度按 8 位小数记账，金额比较在同一精度上进行。
const LEDGER_SCALE = 1e8

const { t } = useI18n()
const appStore = useAppStore()

const selectedUser = ref<{ id: number } | null>(null)
const availableQuota = ref(0)
const overviewLoading = ref(false)
const amount = ref<number | string>('')
const submitting = ref(false)
// 已提交、尚未拿到确定结果的登记。结果未知时锁定用户与金额，重试沿用它的幂等键。
const pendingOperation = ref<AffiliateWithdrawOperation | null>(null)
const outcomeUncertain = computed(() => pendingOperation.value?.outcomeUncertain === true)

let overviewSeq = 0

const amountText = computed(() => String(amount.value ?? '').trim())
const parsedAmount = computed(() => (amountText.value === '' ? Number.NaN : Number(amountText.value)))

const amountError = computed(() => {
  if (outcomeUncertain.value || !selectedUser.value || overviewLoading.value || amountText.value === '') return ''
  const value = parsedAmount.value
  if (!Number.isFinite(value) || Math.round(value * LEDGER_SCALE) <= 0) {
    return t('admin.affiliates.withdraw.amountRequired')
  }
  if (Math.round(value * LEDGER_SCALE) > Math.round(availableQuota.value * LEDGER_SCALE)) {
    return t('admin.affiliates.withdraw.amountExceeds')
  }
  return ''
})

// 结果未知的登记可能已经扣减，重试不受刷新后的可提取额度约束。
const canSubmit = computed(() => {
  if (selectedUser.value === null || submitting.value) return false
  if (outcomeUncertain.value) return true
  return !overviewLoading.value && amountText.value !== '' && amountError.value === ''
})

function formatPreciseAmount(value: number): string {
  return cnyPreciseNumber(value)
}

function showError(error: unknown) {
  appStore.showError(extractI18nErrorMessage(error, t, 'admin.affiliates.errors', t('common.error')))
}

async function findUsers(term: string): Promise<AdminSuggestion[]> {
  const users = await affiliatesAPI.lookupUsers(term)
  return (users || []).map((user) => ({ id: user.id, label: user.email, note: user.username || undefined }))
}

function chooseUser(id?: number) {
  if (id === undefined) clearUser()
  else selectUser(id)
}

async function loadAvailableQuota(userId: number) {
  const seq = ++overviewSeq
  overviewLoading.value = true
  try {
    const overview = await affiliatesAPI.getUserOverview(userId)
    if (seq !== overviewSeq) return
    availableQuota.value = Number(overview.available_quota || 0)
  } catch (error) {
    if (seq !== overviewSeq) return
    availableQuota.value = 0
    // 从未产生过邀请返利的用户没有返利档案，概览接口返回 USER_NOT_FOUND，可提取额度即为 0。
    if (extractApiErrorCode(error) === 'USER_NOT_FOUND') return
    if (!outcomeUncertain.value) selectedUser.value = null
    showError(error)
  } finally {
    if (seq === overviewSeq) overviewLoading.value = false
  }
}

function selectUser(id: number) {
  selectedUser.value = { id }
  availableQuota.value = 0
  amount.value = ''
  void loadAvailableQuota(id)
}

function clearUser() {
  overviewSeq++
  selectedUser.value = null
  availableQuota.value = 0
  overviewLoading.value = false
  amount.value = ''
}

function fillAll() {
  amount.value = Math.round(availableQuota.value * LEDGER_SCALE) / LEDGER_SCALE
}

function resetForm() {
  overviewSeq++
  selectedUser.value = null
  availableQuota.value = 0
  overviewLoading.value = false
  amount.value = ''
  submitting.value = false
  pendingOperation.value = null
}

function handleClose() {
  if (submitting.value) return
  emit('close')
}

async function submit() {
  const user = selectedUser.value
  if (!user || !canSubmit.value) return
  if (!pendingOperation.value) {
    pendingOperation.value = prepareAffiliateWithdrawOperation(user.id, parsedAmount.value)
  }
  const operation = pendingOperation.value
  submitting.value = true
  try {
    const { result, replayed } = await affiliatesAPI.withdrawUserQuota(
      operation.userId,
      { amount: operation.amount },
      operation.key,
    )
    completeAffiliateWithdrawOperation(operation)
    pendingOperation.value = null
    appStore.showSuccess(
      t(replayed ? 'admin.affiliates.withdraw.replayed' : 'admin.affiliates.withdraw.success', {
        amount: `¥${formatPreciseAmount(result.amount)}`,
        remaining: `¥${formatPreciseAmount(result.available_quota_after)}`,
      }),
    )
    emit('success', result)
  } catch (error) {
    showError(error)
    // 网络错误、超时、5xx 与 408/409 时服务端可能已经登记：保留这笔登记，
    // 重试沿用同一请求与幂等键，直到拿到确定结果。
    const status = (error as { status?: number } | null)?.status
    if (!operation.outcomeUncertain && status && status >= 400 && status < 500 && status !== 408 && status !== 409) {
      completeAffiliateWithdrawOperation(operation)
      pendingOperation.value = null
    } else {
      operation.outcomeUncertain = true
    }
    void loadAvailableQuota(operation.userId)
  } finally {
    submitting.value = false
  }
}

watch(
  () => props.show,
  (show) => {
    if (show) resetForm()
  },
  { immediate: true },
)

</script>

<style scoped>
/* A sentence is a line, and a long one breaks in its middle. */
.withdraw-line { display: block; text-wrap: balance; }
.withdraw-amount-line { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-u); }
:root body .withdraw-amount-line > .input-error-text:not(#ag) { margin: 0; text-align: right; }
</style>
