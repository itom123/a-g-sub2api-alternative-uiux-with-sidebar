<template>
  <BaseDialog :show="show" :title="t('payment.admin.orderDetail')" width="wide" @close="emit('close')">
    <!-- The order, its money, its times; then what was asked back, and who did what. -->
    <div v-if="order" class="ag-sections">
      <PaymentLedger :columns="2" :lines="orderLines" />
      <PaymentLedger :columns="2" :lines="moneyLines" />
      <PaymentLedger :columns="2" :lines="timeLines" />
      <SetSection v-if="order.refund_requested_at" :title="t('payment.admin.refundRequestInfo')" bare>
        <PaymentLedger :columns="2" :lines="requestLines" />
      </SetSection>
      <SetSection v-if="auditLogs.length" :title="t('payment.admin.auditLogs')" bare>
        <ol class="order-log">
          <li v-for="log in auditLogs" :key="log.id">
            <strong>{{ log.action }}</strong>
            <span>{{ log.operator || '—' }}</span>
            <time>{{ formatOrderDateTime(log.created_at) }}</time>
            <p v-if="log.detail">{{ log.detail }}</p>
          </li>
        </ol>
      </SetSection>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { formatCny, groupReading } from '@/utils/currency'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import PaymentLedger, { type LedgerLine } from '@/components/payment/PaymentLedger.vue'
import type { PaymentOrder } from '@/types/payment'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import { formatPaymentAmount } from '@/components/payment/currency'

export interface OrderAuditLog {
  id: number
  action: string
  detail: string | null
  operator: string | null
  created_at: string
}

const { t } = useI18n()

const props = withDefaults(defineProps<{
  show: boolean
  order: PaymentOrder | null
  auditLogs?: OrderAuditLog[]
}>(), { auditLogs: () => [] })
const emit = defineEmits<{ (e: 'close'): void }>()

/** 充值金额 (base amount before fee) = pay_amount - fee = pay_amount / (1 + fee_rate/100) */
const baseAmount = computed(() => {
  if (!props.order) return 0
  const feeRate = Number(props.order.fee_rate) || 0
  if (feeRate <= 0) return props.order.pay_amount
  return props.order.pay_amount / (1 + feeRate / 100)
})

/** 手续费 = pay_amount - baseAmount */
const feeAmount = computed(() => {
  if (!props.order) return 0
  const feeRate = Number(props.order.fee_rate) || 0
  if (feeRate <= 0) return 0
  return props.order.pay_amount - baseAmount.value
})

const orderLines = computed<LedgerLine[]>(() => {
  const order = props.order!
  return [
    { key: 'id', label: t('payment.orders.orderId'), value: `#${order.id}` },
    { key: 'status', label: t('payment.orders.status'), status: order.status },
    { key: 'number', label: t('payment.orders.orderNo'), value: order.out_trade_no },
    { key: 'type', label: t('payment.admin.orderType'), value: t('payment.admin.' + order.order_type + 'Order', order.order_type) },
    { key: 'user', label: t('payment.orders.userId'), value: `#${order.user_id}` },
    { key: 'method', label: t('payment.orders.paymentMethod'), value: t('payment.methods.' + order.payment_type, order.payment_type) },
  ]
})
const moneyLines = computed<LedgerLine[]>(() => {
  const order = props.order!
  const gateway = (amount: number) => formatPaymentAmount(amount, order.currency)
  const credit = (amount: number) => groupReading(formatCny(amount))
  const bonus = order.bonus_amount ?? 0
  const lines: LedgerLine[] = []
  if (order.fee_rate > 0) lines.push(
    { key: 'base', label: t('payment.orders.baseAmount'), value: gateway(baseAmount.value) },
    { key: 'fee', label: `${t('payment.orders.fee')} (${order.fee_rate}%)`, value: gateway(feeAmount.value) },
  )
  lines.push(
    { key: 'paid', label: t('payment.orders.payAmount'), value: gateway(order.pay_amount ?? 0), strong: true },
    { key: 'credited', label: t('payment.orders.creditedAmount'), value: credit(order.amount) },
  )
  if (bonus > 0) lines.push({ key: 'bonus', label: t('payment.orders.bonusAmount'), value: `+${credit(bonus)}` })
  if (order.refund_amount) lines.push({ key: 'refund', label: t('payment.admin.refundAmount'), value: credit(order.refund_amount), tone: 'crit' })
  if (order.refund_reason) lines.push({ key: 'reason', label: t('payment.admin.refundReason'), value: order.refund_reason, long: true })
  return lines
})
const timeLines = computed<LedgerLine[]>(() => {
  const order = props.order!
  return [
    { key: 'created', label: t('payment.orders.createdAt'), value: formatOrderDateTime(order.created_at) },
    { key: 'expires', label: t('payment.admin.expiresAt'), value: formatOrderDateTime(order.expires_at) },
    ...(order.paid_at ? [{ key: 'paid', label: t('payment.admin.paidAt'), value: formatOrderDateTime(order.paid_at) }] : []),
    ...(order.completed_at ? [{ key: 'completed', label: t('payment.admin.completedAt'), value: formatOrderDateTime(order.completed_at) }] : []),
  ]
})
const requestLines = computed<LedgerLine[]>(() => {
  const order = props.order!
  return [
    { key: 'at', label: t('payment.admin.refundRequestedAt'), value: formatOrderDateTime(order.refund_requested_at ?? '') },
    { key: 'by', label: t('payment.admin.refundRequestedBy'), value: order.refund_requested_by ? `#${order.refund_requested_by}` : '' },
    { key: 'why', label: t('payment.admin.refundRequestReason'), value: order.refund_request_reason, long: true },
  ]
})
</script>

<style scoped>
/* The log mirrors like every list: what at the left wall, when at the right, who on the axis; the detail under them. */
.order-log { margin: 0; padding: 0; border-top: var(--ag-line) solid var(--ag-wall) !important; list-style: none; }
.order-log > li { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: center; gap: var(--ag-space-02) var(--ag-space-03); min-height: var(--ag-band); padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
.order-log > li + li { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.order-log > li > span { text-align: center; }
.order-log > li > time { text-align: right; }
:root body .order-log > li > p:not(#ag) { grid-column: 1 / -1; margin: 0; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* On a phone the entries have the size of the lines above them, and a time stands on one line. */
@media (max-width: 767px) {
  :root body .order-log > li:not(#ag), :root body .order-log > li > p:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .order-log > li { grid-template-columns: minmax(0, 1fr) auto; }
  .order-log > li > strong { grid-column: 1 / -1; }
  .order-log > li > span { text-align: left; }
}
</style>
