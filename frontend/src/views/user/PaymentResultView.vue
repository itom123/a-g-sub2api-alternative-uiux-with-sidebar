<template>
  <PaymentSheet>
    <div class="ag-sheet pay-card">
      <PaymentState v-if="loading" mark="wait" :title="t('common.loading')" />
      <template v-else>
        <PaymentState :mark="state.mark" :title="state.title">
          <p v-if="isPending">{{ t('payment.result.processingHint') }}</p>
        </PaymentState>
        <!-- The receipt: the order, then the sum, then what it added. -->
        <PaymentLedger v-if="receipt.length" :lines="receipt" />
        <div class="ag-floor" data-bleed>
          <button class="btn btn-secondary" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
          <button class="btn btn-primary" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}</button>
        </div>
      </template>
    </div>
  </PaymentSheet>
</template>

<script setup lang="ts">
import PaymentSheet from '@/components/payment/PaymentSheet.vue'
import PaymentState, { type PaymentMark } from '@/components/payment/PaymentState.vue'
import PaymentLedger, { type LedgerLine } from '@/components/payment/PaymentLedger.vue'
import { cnyNumber, formatCny, groupReading } from '@/utils/currency'

import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  clearPaymentRecoverySnapshot,
  readPaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { usePaymentStore } from '@/stores/payment'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { paymentAPI } from '@/api/payment'
import type { PublicOrderVerifyResult } from '@/api/payment'
import type { OrderStatus, PaymentOrder } from '@/types/payment'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from './paymentUx'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()
const authStore = useAuthStore()
const subscriptionStore = useSubscriptionStore()

type ResolvedOrder = PaymentOrder | PublicOrderVerifyResult

const order = ref<ResolvedOrder | null>(null)
const loading = ref(true)
const currency = ref('CNY')

interface ReturnInfo {
  outTradeNo: string
  money: string
  type: string
  tradeStatus: string
}
const returnInfo = ref<ReturnInfo | null>(null)

const SUCCESS_STATUSES = new Set(['COMPLETED', 'PAID', 'RECHARGING'])
const PENDING_STATUSES = new Set(['PENDING', 'CREATED', 'WAITING', 'PROCESSING'])
const REFUND_STATUSES = new Set(['REFUND_REQUESTED', 'REFUNDING', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED', 'REFUND_FAILED'])
/** The page's title is this state already; the receipt does not say it a second time. */
const TITLED_STATUSES = new Set([...REFUND_STATUSES, 'EXPIRED', 'CANCELLED', 'FAILED'])
const STATUS_REFRESH_INTERVAL_MS = 2000
const STATUS_REFRESH_MAX_ATTEMPTS = 15

let statusRefreshTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false
let fulfillmentRefreshStarted = false
let restoredOrderId: number | undefined
const refreshAttempts = ref(0)

/** 充值金额 = pay_amount / (1 + fee_rate/100)，fee_rate=0 时等于 pay_amount */
const baseAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return order.value.pay_amount ?? 0
  return Math.round((order.value.pay_amount / (1 + feeRate / 100)) * 100) / 100
})

/** 手续费 = pay_amount - baseAmount */
const feeAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return 0
  return Math.round((order.value.pay_amount - baseAmount.value) * 100) / 100
})

const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

const isSuccess = computed(() => {
  return isSuccessStatus(order.value?.status)
})

const isPending = computed(() => {
  return isPendingStatus(order.value?.status)
})

/** What became of the order. One that ran out, was cancelled or was paid back says so: only a failed one is called failed. */
const state = computed<{ mark: PaymentMark; title: string }>(() => {
  if (isSuccess.value) return { mark: 'done', title: t('payment.result.success') }
  if (isPending.value) return { mark: 'wait', title: t('payment.result.processing') }
  const status = normalizeOrderStatus(order.value?.status)
  if (status === 'EXPIRED') return { mark: 'late', title: t('payment.qr.expired') }
  if (status === 'CANCELLED') return { mark: 'closed', title: t('payment.qr.cancelled') }
  if (REFUND_STATUSES.has(status)) return { mark: status === 'REFUND_FAILED' ? 'fail' : 'back', title: t(`payment.status.${status.toLowerCase()}`) }
  return { mark: 'fail', title: t('payment.result.failed') }
})

function normalizedOrderPaymentType(paymentType: string): string {
  return normalizePaymentMethodForDisplay(paymentType || '') || paymentType || ''
}

function formatGatewayAmount(value: number): string {
  return formatPaymentAmount(value, currency.value, localeCode.value)
}

/** Whether money came in. An order that ran out, was cancelled or failed was never paid and credits nothing. */
const isPaid = computed(() => isSuccess.value || REFUND_STATUSES.has(normalizeOrderStatus(order.value?.status)))
const receipt = computed<LedgerLine[]>(() => {
  const rows: LedgerLine[] = []
  const add = (key: string, label: string, value: string, title?: string) => rows.push({ key, label, value, title, strong: key === 'paid' })
  const current = order.value
  const method = (type: string) => add('method', t('payment.orders.paymentMethod'), t(paymentMethodI18nKey(type), normalizedOrderPaymentType(type)))
  if (current) {
    const id = hasOrderId(current) ? `#${current.id}` : ''
    if (current.out_trade_no || id) add('number', t('payment.orders.orderNo'), current.out_trade_no || id, id || undefined)
    if (hasPaymentType(current)) method(current.payment_type)
    if (hasAmountFields(current)) {
      const bonus = orderBonusAmount(current)
      if (current.fee_rate > 0) {
        add('base', t('payment.orders.baseAmount'), formatGatewayAmount(baseAmount.value))
        add('fee', `${t('payment.orders.fee')} (${current.fee_rate}%)`, formatGatewayAmount(feeAmount.value))
      }
      add('paid', t(isPaid.value ? 'payment.orders.payAmount' : 'payment.paymentAmount'), formatGatewayAmount(current.pay_amount))
      const credits = isPaid.value || isPending.value
      if (credits && bonus > 0) add('bonus', t('payment.orders.bonusAmount'), groupReading(`+¥${cnyNumber(bonus, 2)}`))
      // A subscription credits no balance: the line says what it brought, as in the order list.
      if (credits && current.order_type === 'subscription') add('credited', t('payment.orders.creditedAmount'), t('payment.admin.subscriptionOrder'))
      else if (credits && (current.amount !== current.pay_amount || bonus > 0)) add('credited', t('payment.orders.creditedAmount'), groupReading(formatCny(current.amount)))
    }
    if (!TITLED_STATUSES.has(normalizeOrderStatus(current.status))) rows.push({ key: 'status', label: t('payment.orders.status'), status: displayOrderStatus(current.status) })
  } else if (returnInfo.value) {
    // What EasyPay sent back in the address, when the order itself could not be read.
    const info = returnInfo.value
    if (info.outTradeNo) add('number', t('payment.orders.orderNo'), info.outTradeNo)
    if (info.type) method(info.type)
    if (info.money) add('paid', t('payment.orders.payAmount'), formatGatewayAmount(Number(info.money) || 0))
  }
  return rows
})

function setResolvedOrder(nextOrder: ResolvedOrder | null): void {
  order.value = nextOrder
  if (nextOrder && 'currency' in nextOrder && nextOrder.currency) {
    currency.value = normalizePaymentCurrency(nextOrder.currency)
  }
  refreshAfterFulfillment(nextOrder)
}

function refreshAfterFulfillment(nextOrder: ResolvedOrder | null): void {
  if (!nextOrder || fulfillmentRefreshStarted || normalizeOrderStatus(nextOrder.status) !== 'COMPLETED') {
    return
  }
  fulfillmentRefreshStarted = true
  if ('order_type' in nextOrder && nextOrder.order_type === 'subscription') {
    if (authStore.isAuthenticated) {
      void subscriptionStore.fetchActiveSubscriptions(true).catch(() => {
        // A refresh failure must not change the confirmed order status.
      })
    }
    return
  }
  if ('order_type' in nextOrder && nextOrder.order_type !== 'balance') {
    return
  }

  void authStore.refreshUser().catch(() => {
    // The order result remains authoritative even if refreshing profile data fails.
  })
}

function hasOrderId(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'id' in nextOrder && typeof nextOrder.id === 'number'
}

function hasAmountFields(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'pay_amount' in nextOrder && typeof nextOrder.pay_amount === 'number' && 'amount' in nextOrder && typeof nextOrder.amount === 'number'
}

/** 充值赠送额度（USD）；老接口/订阅订单没有该字段时视为 0 */
function orderBonusAmount(target: unknown): number {
  const value = (target as { bonus_amount?: unknown } | null | undefined)?.bonus_amount
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function hasPaymentType(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'payment_type' in nextOrder && typeof nextOrder.payment_type === 'string' && nextOrder.payment_type.trim() !== ''
}

function normalizeOrderStatus(status: string | null | undefined): string {
  return String(status || '').trim().toUpperCase()
}

function displayOrderStatus(status: string): OrderStatus {
  return normalizeOrderStatus(status) as OrderStatus
}

function isSuccessStatus(status: string | null | undefined): boolean {
  return SUCCESS_STATUSES.has(normalizeOrderStatus(status))
}

function isPendingStatus(status: string | null | undefined): boolean {
  return PENDING_STATUSES.has(normalizeOrderStatus(status))
}

// Payment can be accepted before the balance or subscription is credited.
function needsStatusRefresh(status: string | null | undefined): boolean {
  const normalized = normalizeOrderStatus(status)
  return PENDING_STATUSES.has(normalized) || normalized === 'PAID' || normalized === 'RECHARGING'
}

function readRouteQueryString(key: string): string {
  const value = route.query[key]
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : ''
  }
  return typeof value === 'string' ? value : ''
}

function restoreRecoverySnapshot(context: {
  resumeToken: string
  routeOrderId: number
  routeOutTradeNo: string
}) {
  if (typeof window === 'undefined') {
    return null
  }

  const rawSnapshot = window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)
  if (!rawSnapshot) {
    return null
  }

  if (context.resumeToken) {
    return readPaymentRecoverySnapshot(rawSnapshot, {
      resumeToken: context.resumeToken,
    })
  }

  if (!context.routeOrderId && !context.routeOutTradeNo) {
    return null
  }

  const restored = readPaymentRecoverySnapshot(rawSnapshot)
  if (!restored) {
    return null
  }

  if (context.routeOrderId > 0 && restored.orderId !== context.routeOrderId) {
    return null
  }

  if (context.routeOutTradeNo && restored.outTradeNo !== context.routeOutTradeNo) {
    return null
  }

  return restored
}

async function resolveOrderFromResumeToken(resumeToken: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.resolveOrderPublicByResumeToken(resumeToken)
    return result.data
  } catch (_err: unknown) {
    return null
  }
}

async function resolveOrderFromOutTradeNo(outTradeNo: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data
  } catch (_err: unknown) {
    if (disposed) return null
    try {
      const result = await paymentAPI.verifyOrderPublic(outTradeNo)
      return result.data
    } catch (_innerErr: unknown) {
      return null
    }
  }
}

function clearStatusRefreshTimer(): void {
  if (statusRefreshTimer !== null) {
    clearTimeout(statusRefreshTimer)
    statusRefreshTimer = null
  }
}

function clearRecoverySnapshot(): void {
  if (typeof window === 'undefined' || !restoredOrderId) return
  const current = readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY))
  if (current?.orderId !== restoredOrderId) return
  clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY)
}

function clearRecoverySnapshotForTerminalStatus(status: string | null | undefined): void {
  if (!status) return
  if (!isPendingStatus(status)) {
    clearRecoverySnapshot()
  }
}

function scheduleStatusRefresh(refreshOrder: (() => Promise<ResolvedOrder | null>) | null): void {
  clearStatusRefreshTimer()
  if (disposed || !refreshOrder || !needsStatusRefresh(order.value?.status) || refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS) {
    return
  }

  statusRefreshTimer = setTimeout(async () => {
    refreshAttempts.value += 1
    const refreshedOrder = await refreshOrder()
    if (disposed) return
    if (refreshedOrder) {
      setResolvedOrder(refreshedOrder)
      clearRecoverySnapshotForTerminalStatus(refreshedOrder.status)
    }

    scheduleStatusRefresh(refreshOrder)
  }, STATUS_REFRESH_INTERVAL_MS)
}

onMounted(async () => {
  const resumeToken = readRouteQueryString('resume_token')
  const routeOrderId = Number(readRouteQueryString('order_id')) || 0
  let outTradeNo = readRouteQueryString('out_trade_no')
  let orderId = 0
  let resumeTokenLookupFailed = false

  const restored = restoreRecoverySnapshot({
    resumeToken,
    routeOrderId,
    routeOutTradeNo: outTradeNo,
  })
  if (restored?.orderId) {
    orderId = restored.orderId
    restoredOrderId = restored.orderId
  }
  if (restored?.currency) {
    currency.value = normalizePaymentCurrency(restored.currency)
  }
  if (!outTradeNo && restored?.outTradeNo) {
    outTradeNo = restored.outTradeNo
  }

  if (resumeToken) {
    const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
    if (disposed) return
    if (resolvedOrder) {
      setResolvedOrder(resolvedOrder)
      if (!orderId) {
        orderId = hasOrderId(resolvedOrder) ? resolvedOrder.id : 0
      }
    } else if (routeOrderId > 0) {
      resumeTokenLookupFailed = true
      orderId = routeOrderId
    } else {
      resumeTokenLookupFailed = true
    }
  } else if (routeOrderId > 0) {
    orderId = routeOrderId
  }

  const hasLegacyFallbackContext = readRouteQueryString('trade_status').trim() !== ''
  const shouldUsePublicOutTradeNo = outTradeNo !== '' && (hasLegacyFallbackContext || routeOrderId > 0 || orderId > 0)

  if (!order.value && orderId && (!resumeToken || routeOrderId > 0)) {
    try {
      const result = await paymentStore.pollOrderStatus(orderId)
      if (disposed) return
      setResolvedOrder(result)
    } catch (_err: unknown) {
      if (disposed) return
      // Order lookup failed, will try legacy fallback below when possible.
    }
  }

  if (!order.value && shouldUsePublicOutTradeNo && (!resumeToken || resumeTokenLookupFailed)) {
    const legacyOrder = await resolveOrderFromOutTradeNo(outTradeNo)
    if (disposed) return
    if (legacyOrder) {
      setResolvedOrder(legacyOrder)
      if (!orderId) {
        orderId = hasOrderId(legacyOrder) ? legacyOrder.id : 0
      }
    }
  }

  if (!order.value && !orderId && outTradeNo && hasLegacyFallbackContext) {
    returnInfo.value = {
      outTradeNo,
      money: String(route.query.money || ''),
      type: String(route.query.type || ''),
      tradeStatus: String(route.query.trade_status || ''),
    }
  }

  const refreshOrder = async (): Promise<ResolvedOrder | null> => {
    if (resumeToken) {
      const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
      if (disposed) return null
      if (resolvedOrder) {
        return resolvedOrder
      }
    }

    if (orderId) {
      try {
        return await paymentStore.pollOrderStatus(orderId)
      } catch (_err: unknown) {
        if (disposed) return null
        // Fall through to legacy public verification when order polling is unavailable.
      }
    }

    if (shouldUsePublicOutTradeNo) {
      return await resolveOrderFromOutTradeNo(outTradeNo)
    }

    return null
  }

  if (order.value) {
    clearRecoverySnapshotForTerminalStatus(order.value.status)
    scheduleStatusRefresh(refreshOrder)
  } else if (returnInfo.value) {
    clearRecoverySnapshot()
  }
  loading.value = false
})

onBeforeUnmount(() => {
  disposed = true
  clearStatusRefreshTimer()
})
</script>
