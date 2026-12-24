<template>
  <component :is="isPopup ? PaymentSheet : AppLayout">
    <div class="ag-set">
      <PaymentState v-if="initError" mark="fail" :title="t('payment.stripeLoadFailed')">
        <p v-if="initError !== t('payment.stripeLoadFailed')">{{ initError }}</p>
      </PaymentState>
      <PaymentState v-else-if="wechatQrUrl" mark="wait" :title="t('payment.qr.scanWxpay')">
        <template #code>
          <img :src="wechatQrUrl" :alt="t('payment.qr.wechatCode')" class="pay-stripe-code" />
          <span class="pay-stripe-mark"><img :src="wxpayIcon" alt="" /></span>
        </template>
        <span class="sr-only">{{ t('payment.qr.waitingPayment') }}</span>
      </PaymentState>
      <PaymentState v-else-if="stripeSuccess" mark="done" :title="t('payment.result.success')"><p>{{ t('payment.stripeSuccessProcessing') }}</p></PaymentState>
      <PaymentState v-else-if="redirecting" mark="wait" :title="t('payment.qr.payInNewWindow')" />
      <PaymentState v-else-if="stripeError && !showPaymentElement" mark="fail" :title="stripeError" />
      <PaymentState v-else-if="!showPaymentElement" mark="wait" :title="t('common.loading')" />

      <PaymentFacts v-if="order && !loading && !initError" :facts="facts" />

      <!-- No method was chosen before: Stripe's own form, with cards and wallets. -->
      <template v-if="showsForm">
        <div class="pay-stripe-form"><div id="stripe-payment-element"></div></div>
        <p v-if="stripeError" role="alert" class="pay-alert">{{ stripeError }}</p>
        <div class="ag-floor">
          <button class="btn btn-primary" :disabled="stripeSubmitting || !stripeReady" @click="handleGenericPay">{{ stripeSubmitting ? t('common.processing') : t('payment.stripePay') }}</button>
        </div>
      </template>
      <div class="ag-floor">
        <button type="button" data-testid="exit-stripe-payment" class="btn btn-secondary" @click="leavePayment">{{ t('payment.dismissWaiting') }}</button>
        <button v-if="!loading && (initError || showsForm || (stripeError && !showPaymentElement))" class="btn" :class="showsForm ? 'btn-secondary' : 'btn-primary'" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { usePaymentStore } from '@/stores/payment'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { isMobileDevice } from '@/utils/device'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { PAYMENT_RECOVERY_STORAGE_KEY, readPaymentRecoverySnapshot } from '@/components/payment/paymentFlow'
import type { PaymentOrder } from '@/types/payment'
import type { Stripe, StripeElements } from '@stripe/stripe-js'
import AppLayout from '@/components/layout/AppLayout.vue'
import PaymentSheet from '@/components/payment/PaymentSheet.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import PaymentFacts from '@/components/payment/PaymentFacts.vue'
import wxpayIcon from '@/assets/icons/wxpay.svg'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()

// 弹窗模式：指定支付宝或微信方式时跳过 AppLayout
const isPopup = computed(() => !!route.query.method)

const loading = ref(true)
const initError = ref('')
const stripeError = ref('')
const stripeSubmitting = ref(false)
const stripeSuccess = ref(false)
const stripeReady = ref(false)
const order = ref<PaymentOrder | null>(null)
const currency = ref('CNY')
const wechatQrUrl = ref('')
const redirecting = ref(false)
const showPaymentElement = ref(false)
const showsForm = computed(() => showPaymentElement.value && !stripeSuccess.value)
const facts = computed(() => order.value ? [
  { key: 'due', label: t('payment.paymentAmount'), value: formatGatewayAmount(order.value.pay_amount) },
  { key: 'number', label: t('payment.orders.orderNo'), value: order.value.out_trade_no || `#${order.value.id}`, title: `#${order.value.id}`, words: true },
] : [])

let disposed = false
let stripeInstance: Stripe | null = null
let elementsInstance: StripeElements | null = null
let redirectTimer: ReturnType<typeof setTimeout> | null = null

onMounted(async () => {
  const orderId = Number(route.query.order_id)
  const method = String(route.query.method || '')
  const resumeToken = typeof route.query.resume_token === 'string' ? route.query.resume_token : undefined
  // client_secret 只从本浏览器下单时写入的恢复快照读取，且快照订单必须与 URL 订单一致：
  // 不信任 URL 中的 client_secret，避免页面展示的订单与实际收款的 PaymentIntent 被拼接错绑。
  const restored = typeof window !== 'undefined'
    ? readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY), { resumeToken })
    : null
  const clientSecret = orderId && restored?.orderId === orderId ? restored.clientSecret : ''

  if (!orderId || !clientSecret) {
    loading.value = false
    initError.value = t('payment.stripeMissingParams')
    return
  }

  try {
    currency.value = normalizePaymentCurrency(restored?.currency)
    const res = await paymentAPI.getOrder(orderId)
    order.value = res.data
    if (res.data.currency) {
      currency.value = normalizePaymentCurrency(res.data.currency)
    }

    await paymentStore.fetchConfig()
    const publishableKey = paymentStore.config?.stripe_publishable_key
    if (!publishableKey) { initError.value = t('payment.stripeNotConfigured'); return }

    const { loadStripe } = await import('@stripe/stripe-js/pure')
    const stripe = await loadStripe(publishableKey)
    if (disposed) return
    if (!stripe) { initError.value = t('payment.stripeLoadFailed'); return }

    stripeInstance = stripe
    loading.value = false

    // 指定方式直接确认，无需渲染完整 Payment Element
    if (method === 'alipay') {
      await confirmAlipay(stripe, clientSecret, orderId)
    } else if (method === 'wechat_pay') {
      await confirmWechatPay(stripe, clientSecret)
    } else {
      // 未指定方式时渲染完整 Payment Element
      showPaymentElement.value = true
      await nextTick()
      mountPaymentElement(stripe, clientSecret)
    }
  } catch (err: unknown) {
    initError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('payment.stripeLoadFailed'))
  } finally {
    loading.value = false
  }
})

const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

function formatGatewayAmount(value: number): string {
  return formatPaymentAmount(value, currency.value, localeCode.value)
}

async function confirmAlipay(stripe: Stripe, clientSecret: string, orderId: number) {
  redirecting.value = true
  const returnUrl = window.location.origin + '/payment/result?order_id=' + orderId + '&status=success'
  const { error } = await stripe.confirmAlipayPayment(clientSecret, { return_url: returnUrl })
  if (error) {
    redirecting.value = false
    stripeError.value = error.message || t('payment.result.failed')
  }
  // 无错误时 Stripe 会自动跳转
}

async function confirmWechatPay(stripe: Stripe, clientSecret: string) {
  const { paymentIntent, error } = await (stripe as Stripe & {
    confirmWechatPayPayment: (cs: string, opts: Record<string, unknown>) => Promise<{ paymentIntent?: { status: string; next_action?: { wechat_pay_display_qr_code?: { image_data_url?: string } } }; error?: { message?: string } }>
  }).confirmWechatPayPayment(clientSecret, {
    payment_method_options: { wechat_pay: { client: isMobileDevice() ? 'mobile_web' : 'web' } },
  })

  if (error) {
    stripeError.value = error.message || t('payment.result.failed')
    return
  }

  // 从 next_action 中提取二维码
  const qrData = paymentIntent?.next_action?.wechat_pay_display_qr_code?.image_data_url
  if (qrData) {
    wechatQrUrl.value = qrData
    // 轮询支付完成状态
    startPolling()
  } else if (paymentIntent?.status === 'succeeded') {
    stripeSuccess.value = true
    scheduleClose()
  } else {
    stripeError.value = t('payment.result.failed')
  }
}

function mountPaymentElement(stripe: Stripe, clientSecret: string) {
  if (disposed) return
  const isDark = document.documentElement.classList.contains('dark')
  const elements = stripe.elements({
    clientSecret,
    appearance: { theme: isDark ? 'night' : 'stripe', variables: { borderRadius: '0px', colorPrimary: isDark ? '#ffffff' : '#000000' } },
  })
  elementsInstance = elements
  const paymentElement = elements.create('payment', {
    layout: 'tabs',
    paymentMethodOrder: ['alipay', 'wechat_pay', 'card', 'link'],
  } as Record<string, unknown>)
  paymentElement.mount('#stripe-payment-element')
  paymentElement.on('ready', () => { stripeReady.value = true })
}

async function handleGenericPay() {
  if (!stripeInstance || !elementsInstance || stripeSubmitting.value) return
  stripeSubmitting.value = true
  stripeError.value = ''
  try {
    const { error } = await stripeInstance.confirmPayment({
      elements: elementsInstance,
      confirmParams: {
        return_url: window.location.origin + '/payment/result?order_id=' + route.query.order_id + '&status=success',
      },
      redirect: 'if_required',
    })
    if (error) {
      stripeError.value = error.message || t('payment.result.failed')
    } else {
      stripeSuccess.value = true
      scheduleClose()
    }
  } catch (err: unknown) {
    stripeError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('payment.result.failed'))
  } finally {
    stripeSubmitting.value = false
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null

function leavePayment() {
  disposed = true
  if (redirectTimer) clearTimeout(redirectTimer)
  if (pollTimer) clearInterval(pollTimer)
  window.localStorage.removeItem(PAYMENT_RECOVERY_STORAGE_KEY)
  void router.push('/dashboard')
}

function startPolling() {
  const orderId = Number(route.query.order_id)
  if (!orderId || disposed) return
  pollTimer = setInterval(async () => {
    const o = await paymentStore.pollOrderStatus(orderId)
    if (!o || disposed) return
    if (o.status === 'COMPLETED' || o.status === 'PAID') {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
      stripeSuccess.value = true
      wechatQrUrl.value = ''
      scheduleClose()
    }
  }, 3000)
}

function scheduleClose() {
  if (disposed) return
  if (window.opener) {
    redirectTimer = setTimeout(() => { window.close() }, 2000)
  } else {
    redirectTimer = setTimeout(() => {
      router.push({ path: '/payment/result', query: { order_id: String(route.query.order_id || ''), status: 'success' } })
    }, 2000)
  }
}

onUnmounted(() => {
  disposed = true
  if (redirectTimer) clearTimeout(redirectTimer)
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<style scoped>
:root body .pay-alert:not(#ag) { color: var(--ag-crit-ink) !important; }
.pay-stripe-form { display: grid; justify-items: center; padding: calc(var(--ag-u) * 1.5); }
#stripe-payment-element { width: 100%; max-width: 560px; min-height: 200px; }
.pay-stripe-code { width: 240px; height: 240px; }
.pay-stripe-mark { position: absolute; inset: 0; display: grid; place-items: center; width: 40px; height: 40px; margin: auto; pointer-events: none; }
.pay-stripe-mark > img { box-sizing: border-box; width: 40px; height: 40px; padding: 4px; background: #fff; }
</style>
