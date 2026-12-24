<template>
  <BaseDialog :show="show" :title="operation === 'add' ? t('admin.users.deposit') : t('admin.users.withdraw')" width="narrow" @close="$emit('close')">
    <form v-if="user" id="balance-form" @submit.prevent="handleBalanceSubmit">
      <div class="ag-sections">
        <!-- What is there, and what will be: the act stands between the two. -->
        <SetSection :title="user.email" :level="4" bare>
          <dl class="ag-rooms ag-figures">
            <div>
              <dt>{{ t('admin.users.currentBalance') }}</dt>
              <dd>¥{{ formatBalance(user.balance) }}</dd>
            </div>
            <div>
              <dt>{{ t('admin.users.newBalance') }}</dt>
              <dd :class="{ 'ag-figure-alert': calculateNewBalance() < 0 }">{{ form.amount > 0 ? `¥${formatBalance(calculateNewBalance())}` : '—' }}</dd>
            </div>
          </dl>
        </SetSection>
        <div class="ag-form">
          <div class="ag-wide">
            <label :for="`${fieldId}-amount`" class="input-label">{{ operation === 'add' ? t('admin.users.depositAmount') : t('admin.users.withdrawAmount') }}</label>
            <MoneyField :id="`${fieldId}-amount`" v-model.number="form.amount" step="any" min="0" required>
              <template v-if="operation === 'subtract'" #default>
                <button type="button" @click="fillAllBalance">{{ t('admin.users.withdrawAll') }}</button>
              </template>
            </MoneyField>
          </div>
          <div class="ag-wide">
            <label :for="`${fieldId}-notes`" class="input-label">{{ t('admin.users.notes') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <textarea :id="`${fieldId}-notes`" v-model="form.notes" rows="2" class="input"></textarea>
          </div>
        </div>
      </div>
    </form>
    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
        <button type="submit" form="balance-form" :disabled="submitting || !form.amount" class="btn" :class="operation === 'add' ? 'btn-primary' : 'btn-danger'">
          {{ submitting ? t('common.saving') : t(operation === 'add' ? 'admin.users.deposit' : 'admin.users.withdraw') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import MoneyField from '@/components/admin/MoneyField.vue'

import { cnyPreciseNumber } from '@/utils/currency'

import { useId, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'

const fieldId = useId()

const props = defineProps<{ show: boolean, user: AdminUser | null, operation: 'add' | 'subtract' }>()
const emit = defineEmits(['close', 'success']); const { t } = useI18n(); const appStore = useAppStore()

const submitting = ref(false); const form = reactive({ amount: 0, notes: '' })
watch(() => props.show, (v) => { if(v) { form.amount = 0; form.notes = '' } })

// 格式化余额：显示完整精度，去除尾部多余的0
const formatBalance = (value: number) => {
  return cnyPreciseNumber(value)
}

// 填入全部余额
const fillAllBalance = () => {
  if (props.user) {
    form.amount = props.user.balance
  }
}

const calculateNewBalance = () => {
  if (!props.user) return 0
  const result = props.operation === 'add' ? props.user.balance + form.amount : props.user.balance - form.amount
  // 避免浮点数精度问题导致的 -0.00 显示
  return Math.abs(result) < 1e-10 ? 0 : result
}
const handleBalanceSubmit = async () => {
  if (!props.user) return
  if (!form.amount || form.amount <= 0) {
    appStore.showError(t('admin.users.amountRequired'))
    return
  }
  // 退款时验证金额不超过实际余额
  if (props.operation === 'subtract' && form.amount > props.user.balance) {
    appStore.showError(t('admin.users.insufficientBalance'))
    return
  }
  submitting.value = true
  try {
    await adminAPI.users.updateBalance(props.user.id, form.amount, props.operation, form.notes)
    appStore.showSuccess(t(props.operation === 'add' ? 'admin.users.depositSuccess' : 'admin.users.withdrawSuccess')); emit('success'); emit('close')
  } catch (e: any) {
    console.error('Failed to update balance:', e)
    appStore.showError(extractApiErrorMessage(e, t('common.error')))
  } finally { submitting.value = false }
}
</script>
