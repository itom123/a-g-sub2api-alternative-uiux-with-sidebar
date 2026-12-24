<template>
  <BaseDialog :show="show" :title="t('payment.admin.refundOrder')" width="normal" @close="emit('cancel')">
    <form id="refund-form" @submit.prevent="handleSubmit">
      <div class="ag-sections">
        <PaymentLedger :lines="orderLines" />
        <SetSection v-if="requestLines.length" :title="t('payment.admin.refundRequestInfo')" bare>
          <PaymentLedger :lines="requestLines" />
        </SetSection>

        <div class="ag-form">
          <div class="ag-wide">
            <label :for="`${fieldId}-refund-cny`" class="input-label">{{ t('payment.admin.refundAmount') }}</label>
            <div class="refund-sum">
              <span aria-hidden="true">{{ creditedAmountSymbol }}</span>
              <input
                :id="`${fieldId}-refund-cny`"
                v-model.number="refundCny"
                :disabled="!currencyRate"
                type="number"
                step="0.01"
                min="0.01"
                :max="maxRefundableCny"
                class="input"
                required
              />
            </div>
            <p class="input-hint" data-keep>{{ t('payment.admin.maxRefundable') }} {{ credit(maxRefundable) }}</p>
          </div>
          <div class="ag-wide">
            <label :for="`${fieldId}-reason`" class="input-label">{{ t('payment.admin.refundReason') }}</label>
            <textarea :id="`${fieldId}-reason`" v-model="form.reason" rows="3" class="input" :placeholder="t('payment.admin.refundReasonPlaceholder')" required></textarea>
          </div>
        </div>

        <!-- Where the money comes from. What each answer does is said before it is given. -->
        <div class="refund-source">
          <SettingRow :label="t('payment.admin.deductBalance')" :hint="form.deduct_balance ? t('payment.admin.deductBalanceHint') : t('payment.admin.noDeduction')" keep control-id="deduct-balance">
            <Toggle id="deduct-balance" v-model="form.deduct_balance" compact :aria-label="t('payment.admin.deductBalance')" />
          </SettingRow>
        </div>
        <PaymentFacts
          v-if="form.deduct_balance && userBalance != null"
          :facts="[
            { key: 'balance', label: t('payment.admin.userBalance'), value: credit(userBalance) },
            { key: 'amount', label: t('payment.admin.orderAmount'), value: credit(order?.amount) },
          ]"
        />
        <p v-if="form.deduct_balance && balanceInsufficient" class="refund-warning" role="status">{{ t('payment.admin.insufficientBalance') }}</p>
        <p v-if="warning" class="refund-warning" role="alert">{{ warning }}</p>
        <div v-if="requireForce" class="refund-source">
          <SettingRow :label="t('payment.admin.forceRefund')" control-id="force-refund">
            <Toggle id="force-refund" v-model="form.force" compact :aria-label="t('payment.admin.forceRefund')" />
          </SettingRow>
        </div>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('cancel')">{{ t('common.cancel') }}</button>
      <button type="submit" form="refund-form" class="btn btn-danger" :disabled="submitting || !currencyRate || form.amount <= 0 || (requireForce && !form.force)">
        {{ submitting ? t('common.processing') : t('payment.admin.confirmRefund') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { currencyRate, formatCny, fromCny, groupReading, toCny } from '@/utils/currency'
import { useId, reactive, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import PaymentFacts from '@/components/payment/PaymentFacts.vue'
import PaymentLedger, { type LedgerLine } from '@/components/payment/PaymentLedger.vue'
import type { PaymentOrder } from '@/types/payment'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import { formatPaymentAmount } from '@/components/payment/currency'

const fieldId = useId()

const { t } = useI18n()

const props = defineProps<{
  show: boolean
  order: PaymentOrder | null
  submitting?: boolean
  userBalance?: number | null
  requireForce?: boolean
  warning?: string
}>()

const emit = defineEmits<{
  (e: 'confirm', data: { amount: number; reason: string; deduct_balance: boolean; force: boolean }): void
  (e: 'cancel'): void
}>()

const creditedAmountSymbol = '¥'
const credit = (amount?: number | null) => groupReading(formatCny(amount))


const form = reactive({
  amount: 0,
  reason: '',
  deduct_balance: true,
  force: false,
})

// In REFUND_REQUESTED / REFUND_PENDING status, refund_amount is requested/pending, not actually refunded.
// Only PARTIALLY_REFUNDED / REFUNDED have real refund amounts.
const actuallyRefunded = computed(() => {
  if (!props.order) return 0
  const s = props.order.status
  if (s === 'PARTIALLY_REFUNDED' || s === 'REFUNDED') return props.order.refund_amount || 0
  return 0
})

const maxRefundable = computed(() => {
  if (!props.order) return 0
  return props.order.amount - actuallyRefunded.value
})

// Show whole fen in the input but keep the exact ledger credit for a full refund.
const maxRefundableCny = computed(() => Number(toCny(maxRefundable.value).toFixed(2)))
const refundCny = computed({
  get: () => {
    if (!currencyRate.value || form.amount <= 0) return ''
    if (form.amount === maxRefundable.value) return maxRefundableCny.value
    return Number(toCny(form.amount).toPrecision(12))
  },
  set: (value: number | string) => {
    if (!currencyRate.value || value === '') {
      form.amount = 0
      return
    }
    const cny = Number(value)
    form.amount = cny === maxRefundableCny.value ? maxRefundable.value : fromCny(cny)
  }
})

const balanceInsufficient = computed(() => {
  if (props.userBalance == null || !props.order) return false
  return props.userBalance < form.amount
})

watch(() => props.show, (val) => {
  if (val && props.order) {
    // For REFUND_REQUESTED, pre-fill with the requested amount
    if (props.order.status === 'REFUND_REQUESTED' && props.order.refund_amount) {
      form.amount = props.order.refund_amount
    } else {
      form.amount = maxRefundable.value
    }
    form.reason = props.order.refund_request_reason || ''
    form.deduct_balance = true
    form.force = false
  }
})

const orderLines = computed<LedgerLine[]>(() => {
  const order = props.order
  if (!order) return []
  return [
    { key: 'id', label: t('payment.orders.orderId'), value: `#${order.id}` },
    { key: 'paid', label: t('payment.orders.payAmount'), value: formatPaymentAmount(order.pay_amount ?? 0, order.currency) },
    { key: 'credited', label: t('payment.orders.creditedAmount'), value: credit(order.amount) },
    ...(actuallyRefunded.value > 0 ? [{ key: 'refunded', label: t('payment.admin.alreadyRefunded'), value: credit(actuallyRefunded.value), tone: 'crit' as const }] : []),
  ]
})
const requestLines = computed<LedgerLine[]>(() => [
  ...(props.order?.refund_requested_at ? [{ key: 'at', label: t('payment.admin.refundRequestedAt'), value: formatOrderDateTime(props.order.refund_requested_at) }] : []),
  ...(props.order?.refund_request_reason ? [{ key: 'why', label: t('payment.admin.refundRequestReason'), value: props.order.refund_request_reason, long: true }] : []),
])

function handleSubmit() {
  if (!currencyRate.value || !Number.isFinite(form.amount) || form.amount <= 0 || form.amount > maxRefundable.value) return
  if (props.requireForce && !form.force) return
  emit('confirm', { ...form })
}
</script>

<style scoped>
.refund-sum { position: relative; }
.refund-sum > span { position: absolute; top: 50%; left: 12px; transform: translateY(-50%); }
:root body .refund-sum > .input:not(#ag) { padding-inline-start: 32px; }
.refund-source { padding: calc(var(--ag-u) * 1.5); }
@media (max-width: 767px) { .refund-source { padding: var(--ag-u); } }
/* The money is about to move: the word and its mark, on the axis. */
:root body .refund-warning:not(#ag) { margin: 0; padding: 14px calc(var(--ag-u) * 1.5); font-weight: 600; line-height: 20px; text-align: center; color: var(--ag-warn-ink) !important; }
.refund-warning::before { content: '▲ '; }
</style>
