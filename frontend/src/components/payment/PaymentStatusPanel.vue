<template>
  <!-- One payment, from waiting to its end: its state (always the same size), its facts, and the ways on, in one sheet. -->
  <div class="ag-sheet pay-card">
    <PaymentState v-if="outcome === 'success'" mark="done" :title="t('payment.result.success')">
      <p v-if="props.orderType === 'subscription'">{{ t('purchase.bill.received') }}</p>
    </PaymentState>
    <PaymentState v-else-if="outcome === 'cancelled'" mark="closed" :title="t('payment.qr.cancelled')" />
    <PaymentState v-else-if="outcome === 'expired'" mark="late" :title="t('payment.qr.expired')">
      <p>{{ t('payment.qr.expiredDesc') }}</p>
    </PaymentState>
    <!-- Waiting: a code to scan, the wallet app on this phone, or a window of the provider's. -->
    <PaymentState v-else :mark="isMobileAlipayDeepLink && deepLinkState === 'backgrounded' ? 'app' : 'wait'" :title="waitingTitle" :data-test="showsFallback ? 'alipay-qr-fallback' : undefined">
      <template v-if="showQRCode" #code><PaymentQrCode ref="qrView" :value="qrUrl" :method="paymentType" /></template>
      <p v-if="showsFallback">{{ t('payment.qr.alipayFallbackHint') }}</p>
      <!-- Leaving is safe and never cancels: said in every waiting state, before anyone leaves. -->
      <p>{{ t('payment.leavePaymentHint') }}</p>
      <span class="sr-only">{{ t('payment.qr.waitingPayment') }}</span>
    </PaymentState>

    <PaymentFacts :facts="facts" />

    <div class="ag-floor" data-bleed>
      <button v-if="outcome" class="btn btn-primary" @click="handleDone">{{ t('payment.qr.done') }}</button>
      <!-- The ways out, then the way forward: last. -->
      <template v-else>
        <button type="button" data-test="leave-payment" class="btn btn-secondary" @click="handleExit">{{ t('payment.dismissWaiting') }}</button>
        <button class="btn btn-secondary" :disabled="cancelling" @click="handleCancel">{{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
        <template v-if="isMobileAlipayDeepLink && (showsFallback || deepLinkState === 'backgrounded')">
          <button v-if="showsFallback" data-test="save-alipay-qr" class="btn btn-secondary" @click="saveQRCode">{{ t('payment.qr.saveQRCode') }}</button>
          <button data-test="reopen-alipay" class="btn btn-primary" @click="reopenAlipay">{{ t('payment.qr.reopenAlipay') }}</button>
        </template>
        <button v-else-if="payUrl && !isMobileAlipayDeepLink" data-test="reopen-payment" class="btn" :class="showQRCode ? 'btn-secondary' : 'btn-primary'" @click="reopenPopup">{{ t('payment.qr.openPayWindow') }}</button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatCny, groupReading } from '@/utils/currency'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePaymentStore } from '@/stores/payment'
import { useAppStore } from '@/stores'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { getPaymentPopupFeatures, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import type { PaymentOrder } from '@/types/payment'
import PaymentState from './PaymentState.vue'
import PaymentFacts, { type PaymentFact } from './PaymentFacts.vue'
import PaymentQrCode from './PaymentQrCode.vue'
import {
  createAlipayDeepLinkLauncher,
  type AlipayDeepLinkLauncher,
  type AlipayDeepLinkState,
} from './alipayDeepLink'

const props = defineProps<{
  orderId: number
  amount?: number
  payAmount?: number
  qrCode: string
  expiresAt: string
  paymentType: string
  payUrl?: string
  orderType?: string
  currency?: string
  outTradeNo?: string
  paymentSessionId?: number
  mobileAlipayDeepLink?: boolean
}>()

type PaymentOutcome = 'success' | 'cancelled' | 'expired'

const emit = defineEmits<{ done: []; exit: []; success: []; settled: [outcome: PaymentOutcome] }>()

const i18n = useI18n()
const { t } = i18n
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrView = ref<{ canvas: HTMLCanvasElement | null } | null>(null)
const qrUrl = ref('')
const remainingSeconds = ref(0)
const cancelling = ref(false)
const paidOrder = ref<PaymentOrder | null>(null)
const deepLinkState = ref<AlipayDeepLinkState>('idle')
const deepLinkFallbackVisible = ref(false)
const paymentCurrency = computed(() => normalizePaymentCurrency(props.currency))
const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

// Terminal outcome: null = still active, 'success' | 'cancelled' | 'expired'
const outcome = ref<PaymentOutcome | null>(null)

let pollTimer: ReturnType<typeof setInterval> | null = null
let countdownTimer: ReturnType<typeof setInterval> | null = null
let verifyAttempts = 0
let lastVerifyAt = 0
let alipayLauncher: AlipayDeepLinkLauncher | null = null
let disposed = false
let exited = false

const VERIFY_RETRY_INTERVAL_MS = 15000
const VERIFY_RETRY_MAX_ATTEMPTS = 6

const isAlipay = computed(() => isBuiltInAlipayMethod(props.paymentType))
const isWxpay = computed(() => isBuiltInWxpayMethod(props.paymentType))
const isMobileAlipayDeepLink = computed(() => props.mobileAlipayDeepLink === true && isAlipay.value && !!qrUrl.value)
const showQRCode = computed(() => !!qrUrl.value && (!isMobileAlipayDeepLink.value || deepLinkFallbackVisible.value))
const showsFallback = computed(() => isMobileAlipayDeepLink.value && deepLinkFallbackVisible.value)

const scanTitle = computed(() => {
  if (isAlipay.value) return t('payment.qr.scanAlipay')
  if (isWxpay.value) return t('payment.qr.scanWxpay')
  return t('payment.qr.scanToPay')
})

const waitingTitle = computed(() => {
  if (showsFallback.value) return t('payment.qr.alipayFallbackTitle')
  if (isMobileAlipayDeepLink.value) return deepLinkState.value === 'backgrounded' ? t('payment.qr.alipayContinueInApp') : t('payment.qr.alipayOpening')
  return showQRCode.value ? scanTitle.value : t('payment.qr.payInNewWindow')
})

const countdownDisplay = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0')
})

const displayPaymentAmount = computed(() => formatGatewayAmount(props.payAmount || props.amount || 0))
const displayOrderNumber = computed(() => props.outTradeNo || `#${props.orderId}`)

function formatGatewayAmount(value: number, currency?: string | null): string {
  return formatPaymentAmount(value, currency || paymentCurrency.value, localeCode.value)
}

const facts = computed<PaymentFact[]>(() => {
  const order = paidOrder.value
  const number = { key: 'number', label: t('payment.orders.orderNo'), value: order?.out_trade_no || displayOrderNumber.value, title: `#${order?.id ?? props.orderId}`, words: true }
  if (order && outcome.value === 'success') {
    const bonus = order.bonus_amount ?? 0
    return [
      { key: 'paid', label: t('payment.orders.payAmount'), value: formatGatewayAmount(order.pay_amount, order.currency) },
      { key: 'amount', label: t('payment.orders.amount'), value: groupReading(formatCny(order.amount)), note: bonus > 0 ? t('payment.orders.bonusIncluded', { amount: groupReading(formatCny(bonus)) }) : undefined },
      number,
    ]
  }
  // Nobody has paid yet, or nobody will: the sum of the payment, not "paid".
  const due = { key: 'due', label: t('payment.paymentAmount'), value: displayPaymentAmount.value }
  return outcome.value ? [due, number] : [due, { key: 'left', label: t('payment.qr.expiresIn'), value: countdownDisplay.value }, number]
})

function isSuccessStatus(status: string | null | undefined): boolean {
  return status === 'COMPLETED' || status === 'PAID' || status === 'RECHARGING'
}

function reopenPopup() {
  if (props.payUrl) {
    const win = window.open(props.payUrl, 'paymentPopup', getPaymentPopupFeatures())
    if (!win || win.closed) {
      window.location.href = props.payUrl
    }
  }
}

function setOutcome(next: PaymentOutcome) {
  if (outcome.value === next) return
  outcome.value = next
  emit('settled', next)
}

function updateDeepLinkState(state: AlipayDeepLinkState) {
  deepLinkState.value = state
  if (state === 'fallback') {
    deepLinkFallbackVisible.value = true
  } else if (state === 'backgrounded') {
    deepLinkFallbackVisible.value = false
  }
}

function reopenAlipay() {
  alipayLauncher?.launch()
}

function saveQRCode() {
  const canvas = qrView.value?.canvas
  if (!canvas) return
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = `alipay-${props.outTradeNo || props.orderId}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
}

async function tryRecoverPendingOrder(order: PaymentOrder): Promise<PaymentOrder> {
  if (!isWxpay.value && !isAlipay.value) return order
  const outTradeNo = String(order.out_trade_no || '').trim()
  if (!outTradeNo) return order
  const normalizedStatus = String(order.status || '').trim().toUpperCase()
  if (normalizedStatus !== 'PENDING') return order
  const now = Date.now()
  if (verifyAttempts >= VERIFY_RETRY_MAX_ATTEMPTS || now - lastVerifyAt < VERIFY_RETRY_INTERVAL_MS) {
    return order
  }

  lastVerifyAt = now
  verifyAttempts += 1
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data ?? order
  } catch {
    return order
  }
}

let pollInFlight = false
async function pollStatus() {
  if (!props.orderId || outcome.value || disposed || exited) return
  // 防重入：接口（含 verifyOrder 二次确认）响应慢于 3 秒轮询间隔时避免并发重叠请求。
  if (pollInFlight) return
  pollInFlight = true
  try {
    let order = await paymentStore.pollOrderStatus(props.orderId)
    if (!order) return
    // 已进入终态则不再处理迟到的响应。
    if (disposed || exited || outcome.value) return
    order = await tryRecoverPendingOrder(order)
    if (disposed || exited || outcome.value) return
    if (isSuccessStatus(order.status)) {
      cleanup()
      paidOrder.value = order
      setOutcome('success')
      emit('success')
    } else if (order.status === 'CANCELLED') {
      cleanup()
      setOutcome('cancelled')
    } else if (order.status === 'EXPIRED' || order.status === 'FAILED') {
      cleanup()
      setOutcome('expired')
    }
  } finally {
    pollInFlight = false
  }
}

function startCountdown(seconds: number) {
  remainingSeconds.value = Math.max(0, seconds)
  const deadline = Date.now() + remainingSeconds.value * 1000
  if (remainingSeconds.value <= 0) { setOutcome('expired'); return }
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
    if (remainingSeconds.value <= 0) { setOutcome('expired'); cleanup() }
  }, 1000)
}

async function handleCancel() {
  if (!props.orderId || cancelling.value || exited || disposed) return
  cancelling.value = true
  try {
    if (props.paymentSessionId) {
      await paymentAPI.cancelSubscriptionSession(props.paymentSessionId)
    } else {
      const response = await paymentAPI.cancelOrder(props.orderId)
      if (response?.data?.message === 'already_paid') {
        if (!exited && !disposed) await pollStatus()
        return
      }
    }
    if (exited || disposed) return
    cleanup()
    setOutcome('cancelled')
    handleDone()
  } catch (err: unknown) {
    if (!exited && !disposed) appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally { cancelling.value = false }
}

function handleDone() {
  if (exited || disposed) return
  exited = true
  cleanup()
  emit('done')
}

function handleExit() {
  if (exited || disposed) return
  exited = true
  cleanup()
  emit('exit')
}

function cleanup() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  alipayLauncher?.dispose()
  alipayLauncher = null
}

// Initialize on mount
qrUrl.value = props.qrCode
verifyAttempts = 0
lastVerifyAt = 0
let seconds = 30 * 60
if (props.expiresAt) {
  seconds = Math.floor((new Date(props.expiresAt).getTime() - Date.now()) / 1000)
}
startCountdown(seconds)
pollTimer = setInterval(pollStatus, 3000)

onMounted(() => {
  if (!isMobileAlipayDeepLink.value) return
  alipayLauncher = createAlipayDeepLinkLauncher({
    qrCode: qrUrl.value,
    document,
    lifecycleTarget: window,
    userAgent: window.navigator.userAgent,
    assignLocation: (url) => window.location.assign(url),
    onStateChange: updateDeepLinkState,
  })
  alipayLauncher.launch()
})
onUnmounted(() => { disposed = true; cleanup() })
</script>
