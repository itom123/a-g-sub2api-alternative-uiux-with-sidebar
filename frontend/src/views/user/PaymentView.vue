<template>
  <AppLayout>
    <div class="ag-set" :aria-busy="loading">
      <!-- The head never moves, and it is quiet: the way out at the frame's left edge in every state, whose balance is
           topped up or the way back to the plans at its right edge. The ways are links, not buttons: the index beside the
           page leads there too. What the page is about stands between them, unless the tabs below say it. -->
      <header class="ag-title-card pay-head">
        <div class="ag-title-side">
          <button type="button" data-testid="exit-checkout" class="ag-cell-link pay-way" @click="goToDashboard">{{ t('payment.exitCheckout') }}</button>
        </div>
        <h3 v-if="headTitle && !showsTabs">{{ headTitle }}</h3>
        <span v-else></span>
        <div v-if="offersPlans || showsAccount" class="ag-title-side">
          <button v-if="offersPlans" type="button" class="ag-cell-link pay-way" @click="leaveSubscriptionCheckout">{{ t('purchase.bill.back') }}</button>
          <p v-else class="pay-account" :title="accountName"><span>{{ t('payment.rechargeAccount') }}</span><strong>{{ accountName }}</strong></p>
        </div>
      </header>

      <PageLoading v-if="loading" />
      <EmptyState v-else-if="checkoutFailed" role="alert" :title="t('payment.loadFailed')" retry @retry="loadCheckout" />
      <template v-else>
        <PaymentAlert v-if="activeTab === 'subscription' && sessionsError" retry @retry="retrySavedBills">{{ sessionsError }}</PaymentAlert>
        <ViewTabs v-if="showsTabs" v-model="activeTab" id-base="payment" :tabs="tabViews" :label="t('payment.title')" />

        <!-- Paying: one state for both kinds of order -->
        <PaymentStatusPanel
          v-if="paymentPhase === 'paying'"
          :order-id="paymentState.orderId"
          :amount="paymentState.amount"
          :pay-amount="paymentState.payAmount"
          :qr-code="paymentState.qrCode"
          :expires-at="paymentState.expiresAt"
          :payment-type="paymentState.paymentType"
          :pay-url="paymentState.payUrl"
          :order-type="paymentState.orderType"
          :currency="paymentState.currency || selectedCurrency"
          :out-trade-no="paymentState.outTradeNo"
          :payment-session-id="paymentState.orderType === 'subscription' ? paymentSessionId || undefined : undefined"
          :mobile-alipay-deep-link="paymentState.alipayMobilePrecreateDeepLink"
          @done="onPaymentDone"
          @exit="leaveSubscriptionCheckout"
          @success="onPaymentSuccess"
          @settled="onPaymentSettled"
        />
        <!-- Making the order: the same state, before it has a number -->
        <div v-else-if="submitting" class="ag-sheet pay-card">
          <PaymentState mark="wait" :title="t('common.processing')" />
          <PaymentFacts :facts="creatingFacts" />
        </div>
        <!-- Neither top-up nor subscriptions available (balance recharge disabled via API while subscriptions are off) -->
        <EmptyState v-else-if="tabs.length === 0" :title="t('payment.billingUnavailable')" :description="t('payment.billingUnavailableHint')" />

        <template v-else-if="activeTab === 'recharge'">
          <EmptyState v-if="enabledMethods.length === 0" v-bind="panel('recharge')" :title="t('payment.notAvailable')" />
          <!-- Top-up is one flow, so one frame: the sum, the usual sums, the way to pay, what comes of it. One button under it. -->
          <template v-else>
            <div class="pay-flow" v-bind="panel('recharge')">
              <div class="ag-sections">
                <!-- 充值赠送活动文案（后台 Markdown 配置，空则不渲染） -->
                <div v-if="renderedBonusNotice" class="markdown-body pay-notice" data-testid="recharge-bonus-notice" v-html="renderedBonusNotice"></div>
                <AmountInput
                  v-model="amount"
                  :amounts="[10, 20, 50, 100, 200, 500, 1000, 2000, 5000]"
                  :min="globalMinAmount"
                  :max="globalMaxAmount"
                  :bonus-tiers="rechargeBonusTiers"
                  :bonus-mode="rechargeBonusMode"
                  :multiplier="balanceRechargeMultiplier"
                  :currency="selectedCurrency"
                  :error="amountError"
                />
                <PaymentMethodSelector :methods="methodOptions" :selected="selectedMethod" @select="selectedMethod = $event" />
                <PaymentFacts v-if="rechargeFacts.length" :facts="rechargeFacts" />
              </div>
            </div>
            <div class="ag-floor">
              <button class="btn btn-primary" :disabled="!canSubmit || submitting" @click="handleSubmitRecharge">{{ validAmount > 0 ? `${t('payment.createOrder')} ${formatSelectedPaymentAmount(totalAmount)}` : t('payment.createOrder') }}</button>
            </div>
          </template>
        </template>

        <!-- One plan, before it is paid: its price as the page's figure, what is still to be said about it, and one row of
             buttons, the way forward last -->
        <template v-else-if="selectedPlan">
          <div class="pay-flow">
            <div class="ag-sections">
              <div class="ag-star" data-testid="subscription-payment-progress">
                <p class="account-caption">{{ [platformLabel(selectedPlan.group_platform || ''), selectedSession ? t('purchase.installment.total') : ''].filter(Boolean).join(' · ') }}</p>
                <div class="account-hero-amount">
                  <p class="account-hero-figure" :style="{ '--ag-digits': planPrice.length }">{{ planPrice }}</p>
                </div>
                <p class="account-caption"><s v-if="selectedPlan.original_price && !selectedPlan.fixed_price_cny">{{ formatSelectedSubscriptionPaymentAmount(selectedPlan.original_price) }}</s> {{ [`${subscriptionCurrency} / ${planValiditySuffix}`, ...limitsLine(selectedPlan)].join(' · ') }}</p>
                <p v-if="selectedPlan.description" class="account-caption pay-words">{{ subscriptionWeeklyCopy(selectedPlan.description) }}</p>
                <p class="pay-sentence" role="status">{{ billSentence }}</p>
              </div>
              <PaymentFacts v-if="planFacts.length" :facts="planFacts" />
              <ol v-if="selectedSession?.orders?.length" class="pay-rows">
                <li v-for="order in selectedSession.orders" :key="order.id" class="pay-row">
                  <span>#{{ order.installment_number || order.id }}</span>
                  <OrderNumber :value="order.out_trade_no || '—'" />
                  <span>{{ formatDateTime(order.paid_at || order.created_at || order.expires_at) }}</span>
                  <OrderStatusBadge :status="order.status" />
                  <span>{{ formatSubscriptionAmount(order.pay_amount) }}</span>
                </li>
              </ol>
              <PaymentMethodSelector v-if="enabledMethods.length > 1 && canPay" :methods="subMethodOptions" :selected="selectedMethod" @select="selectedMethod = $event" />
            </div>
          </div>
          <PaymentAlert v-if="quoteError" retry @retry="refreshCheckoutQuote">{{ quoteError }}</PaymentAlert>
          <PaymentAlert v-if="selectedSession?.overpaid_amount" tone="warn">{{ t('purchase.bill.excess', {amount: formatSubscriptionAmount(selectedSession.overpaid_amount)}) }}</PaymentAlert>
          <div v-if="canReopen || canPay || (selectedSession && (sessionHasPendingOrder || canCancelBill))" class="ag-floor">
            <button v-if="selectedSession && canCancelBill" type="button" data-testid="cancel-subscription-bill" class="btn btn-secondary" :disabled="cancellingBill" @click="cancelPendingSubscription">{{ cancellingBill ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
            <button v-if="selectedSession && sessionHasPendingOrder" class="btn btn-secondary" :disabled="quoteLoading" @click="checkBillPayment">{{ t('purchase.bill.checkStatus') }}</button>
            <button v-if="canReopen" class="btn btn-primary" @click="reopenPendingPayment">{{ t('purchase.bill.reopen') }}</button>
            <button v-if="canPay" class="btn btn-primary" :disabled="!canSubmitSubscription || submitting" @click="confirmSubscribe">{{ t('purchase.bill.pay', {amount: formatSubscriptionAmount(subscriptionPaymentDue)}) }}</button>
          </div>
        </template>

        <!-- The plans, side by side, row by row -->
        <template v-else>
          <EmptyState v-if="checkout.plans.length === 0" v-bind="panel('subscription')" :title="t('payment.noPlans')" />
          <PlanRows v-else v-slot="{ item, row }" v-bind="panel('subscription')" :items="checkout.plans" :columns="planColumns" :narrow="planColumns > 3 ? 2 : planColumns">
            <SubscriptionPlanCard :plan="item" :siblings="checkout.plans" :row="row" :active-subscriptions="activeSubscriptions" @select="selectPlan" />
          </PlanRows>
          <SetSection v-if="activeSubscriptions.length > 0" :title="t('payment.activeSubscription')" bare>
            <ul class="ag-rooms" data-stack :style="{ '--ag-rooms': roomColumns(activeSubscriptions.length, 3) }">
              <li v-for="(sub, index) in activeSubscriptions" :key="sub.id" class="ag-room pay-active" :style="lastRoom(index, activeSubscriptions.length, roomColumns(activeSubscriptions.length, 3))">
                <strong>{{ sub.group?.name || t('payment.groupFallback', { id: sub.group_id }) }}</strong>
                <span>{{ activeFacts(sub) }}</span>
              </li>
            </ul>
          </SetSection>
        </template>

        <!-- The other bills, what keeps them, and the older ones: one part. With no other bill the note stands under the
             buttons of the open one, as one more line of the page. -->
        <div v-if="activeTab === 'subscription' && otherBills.length" class="ag-part">
          <SetSection :title="t('purchase.bill.history')" bare data-testid="subscription-bill-history">
            <ol class="pay-rows">
              <li v-for="bill in otherBills" :key="bill.id">
                <button type="button" class="pay-row" @click="openBill(bill)">
                  <span>{{ bill.plan_name || checkout.plans.find(plan => plan.id === bill.plan_id)?.name }}</span>
                  <span>#{{ bill.id }}</span>
                  <span>{{ formatDateTime(bill.created_at) }}</span>
                  <OrderStatusBadge v-if="BILL_STATES[bill.status]" :status="BILL_STATES[bill.status]!" />
                  <span v-else>{{ t('purchase.bill.open') }}</span>
                  <!-- Paid of the whole; paid in full it is one sum -->
                  <span v-if="bill.paid_amount === bill.target_amount">{{ formatPaymentAmount(bill.target_amount, bill.currency, localeCode) }}</span>
                  <span v-else :title="`${t('purchase.installment.paid')} / ${t('purchase.installment.total')}`">{{ formatPaymentAmount(bill.paid_amount, bill.currency, localeCode) }} / {{ formatPaymentAmount(bill.target_amount, bill.currency, localeCode) }}</span>
                </button>
              </li>
            </ol>
          </SetSection>
          <p class="pay-words pay-foot ag-frameless">{{ t('purchase.bill.saved') }}</p>
          <div v-if="historyPage * 20 < historyTotal" class="ag-floor">
            <button class="btn btn-secondary" :disabled="historyLoading" @click="loadHistory(true)">{{ t('purchase.bill.older') }}</button>
          </div>
        </div>
        <p v-else-if="activeTab === 'subscription' && paymentSessions.length" class="pay-words pay-foot ag-frameless">{{ t('purchase.bill.saved') }}</p>

        <!-- Help from the operator: the picture and its words are twins; one alone stands on the axis -->
        <div v-if="(checkout.help_text || checkout.help_image_url) && paymentPhase === 'select' && !selectedPlan && !submitting" class="ag-rooms" data-stack :style="{ '--ag-rooms': checkout.help_text && checkout.help_image_url ? 2 : 1 }">
          <div v-if="checkout.help_image_url" class="ag-room"><img :src="checkout.help_image_url" alt="" class="pay-help-image" @click="previewImage = checkout.help_image_url" /></div>
          <div v-if="checkout.help_text" class="ag-room"><div class="markdown-body pay-help-words" v-html="renderedHelpText"></div></div>
        </div>
      </template>
    </div>
    <!-- Several plans of one group: which one to renew with -->
    <BaseDialog :show="showRenewalModal" :title="t('payment.selectPlan')" :width="renewalPlans.length > 1 ? 'wide' : 'normal'" close-on-click-outside @close="closeRenewalModal">
      <div class="ag-sections">
        <div class="ag-rooms pay-plans" data-stack :style="{ '--ag-rooms': renewalColumns }">
          <SubscriptionPlanCard v-for="plan in renewalPlans" :key="plan.id" :plan="plan" :siblings="renewalPlans" :active-subscriptions="activeSubscriptions" @select="selectPlanFromModal" />
        </div>
      </div>
    </BaseDialog>
    <!-- The help picture, full size -->
    <Teleport :to="floatingLayer()">
      <Transition name="modal">
        <div v-if="previewImage" class="fixed inset-0 z-[60] flex items-center justify-center bg-black/70" role="dialog" aria-modal="true" @click="previewImage = ''">
          <img :src="previewImage" alt="" class="pay-help-large" />
        </div>
      </Transition>
    </Teleport>
  </AppLayout>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { subscriptionWeeklyCopy } from '@/utils/subscriptionDisplay'
import PageLoading from '@/components/common/PageLoading.vue'
import { cnyNumber, groupReading, toCny } from '@/utils/currency'

import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import '@/styles/announcement-markdown.css'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { usePaymentStore } from '@/stores/payment'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { useAppStore } from '@/stores'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { paymentAPI } from '@/api/payment'
import { extractApiErrorMessage, extractI18nErrorMessage } from '@/utils/apiError'
import { isMobileDevice } from '@/utils/device'
import { formatDateTime } from '@/utils/format'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel, type PeakRateFields } from '@/utils/peak-rate'
import type { UserSubscription } from '@/types'
import type { SubscriptionPlan, CheckoutInfoResponse, CreateOrderRequest, CreateOrderResult, OrderStatus, OrderType, PaymentSessionSummary, SubscriptionCheckout } from '@/types/payment'
import { formatBalanceRechargeMultiplier, formatRechargeBonusNumber, normalizeRechargeBonusMode, normalizeRechargeBonusTiers, quoteRechargeBonus } from '@/utils/rechargeBonus'
import AppLayout from '@/components/layout/AppLayout.vue'
import AmountInput from '@/components/payment/AmountInput.vue'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import PaymentAlert from '@/components/payment/PaymentAlert.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import PaymentFacts, { type PaymentFact } from '@/components/payment/PaymentFacts.vue'
import OrderNumber from '@/components/payment/OrderNumber.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import { lastRoom, roomColumns } from '@/components/payment/rooms'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { METHOD_ORDER, getPaymentPopupFeatures } from '@/components/payment/providerConfig'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  buildCreateOrderPayload,
  clearPaymentRecoverySnapshot,
  decidePaymentLaunch,
  getVisibleMethods,
  normalizeVisibleMethod,
  readPaymentRecoverySnapshot,
  type PaymentRecoverySnapshot,
  writePaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { platformLabel } from '@/utils/platformColors'
import PlanRows from '@/components/payment/PlanRows.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import { DEFAULT_PAYMENT_CURRENCY, formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { planValiditySuffix as validitySuffixOf } from '@/components/payment/validity'
import type { PaymentMethodOption } from '@/components/payment/PaymentMethodSelector.vue'
import { buildPaymentErrorToastMessage, describePaymentScenarioError } from './paymentUx'
import { hasWechatResumeQuery, parseWechatResumeRoute, stripWechatResumeQuery } from './paymentWechatResume'
import { hasActivePlatformSubscription, isOpenSubscriptionBill, shouldRefreshSubscriptionBill } from './subscriptionCheckout'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const paymentStore = usePaymentStore()
const subscriptionStore = useSubscriptionStore()
const appStore = useAppStore()

const user = computed(() => authStore.user)
const activeSubscriptions = computed(() => subscriptionStore.activeSubscriptions)

function getDaysRemaining(expiresAt: string): number {
  const diff = new Date(expiresAt).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
}

const peakRateLabel = (fields?: PeakRateFields | null) => formatPeakRateWindow(fields, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
/** The limits of a plan or of a subscription, in one line. */
function limitsLine(fields: (PeakRateFields & { rate_multiplier?: number; weekly_limit_usd?: number | null }) | null | undefined): string[] {
  return [
    `${t('payment.planCard.rate')} ×${fields?.rate_multiplier ?? 1}`,
    ...(hasPeakRate(fields) ? [`${t('payment.planCard.peakRate')} ${peakRateLabel(fields)}`] : []),
    ...(fields?.weekly_limit_usd ? [`${t('payment.planCard.weeklyLimit')} ${groupReading(`¥${cnyNumber(fields.weekly_limit_usd, 0)}`)}`] : []),
  ]
}
function activeFacts(sub: UserSubscription): string {
  return [
    platformLabel(sub.group?.platform || ''),
    ...limitsLine(sub.group),
    sub.expires_at ? t('userSubscriptions.daysRemaining', { days: getDaysRemaining(sub.expires_at) }) : t('userSubscriptions.noExpiration'),
  ].filter(Boolean).join(' · ')
}

const loading = ref(true)
/** The plans, the limits and the ways to pay could not be read: the page says so and reads them again. */
const checkoutFailed = ref(false)
const ready = computed(() => !loading.value && !checkoutFailed.value)
const submitting = ref(false)
const errorMessage = ref('')
const errorHintMessage = ref('')
const activeTab = ref<'recharge' | 'subscription'>('recharge')
const amount = ref<number | null>(null)
const selectedMethod = ref('')
const selectedPlan = ref<SubscriptionPlan | null>(null)
const paymentSessionId = ref<number | null>(null)
const paymentSessions = ref<PaymentSessionSummary[]>([])
const checkoutQuote = ref<SubscriptionCheckout | null>(null)
const quoteLoading = ref(false)
const sessionsLoaded = ref(false)
const sessionsError = ref('')
const quoteError = ref('')
const historyPage = ref(1)
const historyTotal = ref(0)
const historyLoading = ref(false)
let quoteRevision = 0
let subscriptionRequest: { fingerprint: string; key: string } | null = null
const selectedSession = computed(() => paymentSessions.value.find(s => s.id === paymentSessionId.value))
const subscriptionInstallmentRemaining = computed(() => selectedSession.value
  ? Math.max(0, Math.round((selectedSession.value.target_amount - selectedSession.value.paid_amount) * 100) / 100)
  : (checkoutQuote.value ? checkoutQuote.value.total_cents / 100 : subTotalAmount.value))
const subscriptionOnly = computed(() => route.path === '/subscription')
// An uncertain gateway payment still blocks another charge, but never navigation.
const sessionHasPendingOrder = computed(() => !!checkoutQuote.value?.pending_order || (selectedSession.value?.orders?.some(order =>
  ['PAID', 'RECHARGING'].includes(order.status)
  || (!order.paid_at && !order.provider_closed && !['COMPLETED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(order.status))
) ?? false))
const canContinueLegacyBill = computed(() => selectedSession.value?.status === 'PENDING' && selectedSession.value.paid_amount > 0)
const canPay = computed(() => (!selectedSession.value || canContinueLegacyBill.value) && !sessionHasPendingOrder.value)
const canCancelBill = computed(() => !!selectedSession.value && ['PENDING', 'CANCELLING'].includes(selectedSession.value.status) && !selectedSession.value.paid_amount)
/** A bill's state in the words of an order. One whose cancelling is still being checked has no word of its own: it says "view bill". */
const BILL_STATES: Record<string, OrderStatus | undefined> = { PENDING: 'PENDING', PAID: 'PAID', ALLOCATION_FAILED: 'PAID', FULFILLED: 'COMPLETED', CANCELLED: 'CANCELLED', REFUNDED: 'REFUNDED' }
/** The open bill is on the page already; the list holds the others. */
const otherBills = computed(() => paymentSessions.value.filter(bill => bill.id !== paymentSessionId.value))
const canReopen = computed(() => sessionHasPendingOrder.value && !!checkoutQuote.value?.pending_order && !checkoutQuote.value.pending_order.checking && selectedSession.value?.status !== 'CANCELLING')
let sessionRefreshTimer: ReturnType<typeof setInterval> | undefined
let sessionRefreshInFlight = false
let disposed = false
let checkoutRevision = 0
const cancellingBill = ref(false)

function stopSessionRefresh() {
  if (sessionRefreshTimer) clearInterval(sessionRefreshTimer)
  sessionRefreshTimer = undefined
}

function updateSessionRefresh() {
  const needsRefresh = selectedSession.value && shouldRefreshSubscriptionBill(selectedSession.value)
  if (!needsRefresh) { stopSessionRefresh(); return }
  if (!sessionRefreshTimer && !disposed) {
    sessionRefreshTimer = setInterval(() => { void refreshPaymentSessions().catch(() => {}) }, 5000)
  }
}
watch(selectedSession, updateSessionRefresh)
onUnmounted(() => {
  disposed = true
  checkoutRevision++
  quoteRevision++
  stopSessionRefresh()
})

async function refreshPaymentSessions() {
  if (sessionRefreshInFlight || disposed) return
  sessionRefreshInFlight = true
  try {
    const res = await paymentAPI.getMyPaymentSessions()
    if (disposed) return
    sessionsLoaded.value = true
    sessionsError.value = ''
    const known = new Map(paymentSessions.value.map(item => [item.id, item]))
    for (const item of res.data) known.set(item.id, item)
    paymentSessions.value = [...known.values()].sort((a, b) => b.id - a.id)
    await refreshCheckoutQuote()
    updateSessionRefresh()
  } finally { sessionRefreshInFlight = false }
}
async function retrySavedBills() {
  try {
    await refreshPaymentSessions()
    const bill = paymentSessions.value.find(item => item.plan_id === selectedPlan.value?.id && isOpenSubscriptionBill(item))
    if (bill && paymentSessionId.value) openBill(bill)
    await refreshCheckoutQuote()
  } catch { sessionsError.value = t('purchase.bill.loadFailed') }
}
async function refreshCheckoutQuote() {
  const revision = ++quoteRevision
  if (!selectedPlan.value || !selectedMethod.value || disposed) { checkoutQuote.value = null; quoteLoading.value = false; return }
  quoteLoading.value = true
  quoteError.value = ''
  try {
    const response = await paymentAPI.getSubscriptionCheckout(selectedPlan.value.id, paymentSessionId.value, selectedMethod.value)
    if (revision === quoteRevision) checkoutQuote.value = response.data
  } catch (error: unknown) {
    if (revision === quoteRevision) { checkoutQuote.value = null; quoteError.value = extractApiErrorMessage(error, t('common.error')) }
  } finally { if (revision === quoteRevision) quoteLoading.value = false }
}
async function loadHistory(more = false) {
  historyLoading.value = true
  try {
    const page = more ? historyPage.value + 1 : 1
    const response = await paymentAPI.getPaymentSessions(page)
    historyTotal.value = response.data.total
    historyPage.value = page
    const merged = new Map(paymentSessions.value.map(item => [item.id, item]))
    for (const item of response.data.items) merged.set(item.id, item)
    paymentSessions.value = [...merged.values()].sort((a, b) => b.id - a.id)
  } catch (error: unknown) { appStore.showError(extractApiErrorMessage(error, t('common.error'))) }
  finally { historyLoading.value = false }
}
function openBill(session: PaymentSessionSummary) {
  leaveSubscriptionCheckout()
  const plan = checkout.value.plans.find(item => item.id === session.plan_id)
  selectedPlan.value = plan || {id:session.plan_id,group_id:session.subscription_group_id,name:session.plan_name || t('purchase.bill.title'),description:'',price:0,fixed_price_cny:session.target_amount,validity_days:30,validity_unit:'days',features:[],for_sale:false,sort_order:0}
  paymentSessionId.value = session.id
  activeTab.value = 'subscription'
  resetPayment()
}
async function checkBillPayment() {
  if (!paymentSessionId.value || quoteLoading.value) return
  try {
    await paymentAPI.reconcileSession(paymentSessionId.value)
    await refreshPaymentSessions()
  } catch (error: unknown) { appStore.showError(extractApiErrorMessage(error, t('common.error'))) }
}
function reopenPendingPayment() {
  const order = checkoutQuote.value?.pending_order
  if (!order || order.checking) return
  paymentState.value = {...emptyPaymentState(),orderId:order.id,amount:0,payAmount:order.pay_amount,currency:order.currency,expiresAt:order.expires_at,paymentType:order.payment_type,outTradeNo:order.out_trade_no,payUrl:order.pay_url,qrCode:order.qr_code,orderType:'subscription',createdAt:Date.now()}
  paymentPhase.value = 'paying'
}
watch([() => selectedPlan.value?.id, paymentSessionId, selectedMethod, () => selectedSession.value?.paid_amount], () => {
  void refreshCheckoutQuote()
})
const previewImage = ref('')

const paymentPhase = ref<'select' | 'paying'>('select')

interface CreateOrderOptions {
  openid?: string
  wechatResumeToken?: string
  paymentType?: string
  isResume?: boolean
  mobileQrFallbackAttempted?: boolean
}

interface WeixinJSBridgeLike {
  invoke(
    action: string,
    payload: Record<string, unknown>,
    callback: (result: Record<string, unknown>) => void,
  ): void
}

function emptyPaymentState(): PaymentRecoverySnapshot {
  return {
    orderId: 0,
    amount: 0,
    qrCode: '',
    expiresAt: '',
    paymentType: '',
    payUrl: '',
    outTradeNo: '',
    clientSecret: '',
    intentId: '',
    currency: '',
    countryCode: '',
    paymentEnv: '',
    payAmount: 0,
    orderType: '',
    paymentMode: '',
    resumeToken: '',
    alipayMobilePrecreateDeepLink: false,
    createdAt: 0,
  }
}

function getWeixinJSBridge(): WeixinJSBridgeLike | undefined {
  return (window as Window & { WeixinJSBridge?: WeixinJSBridgeLike }).WeixinJSBridge
}

function waitForWeixinJSBridge(timeoutMs = 4000): Promise<WeixinJSBridgeLike | null> {
  const existing = getWeixinJSBridge()
  if (existing) return Promise.resolve(existing)

  return new Promise((resolve) => {
    let settled = false
    const finish = (bridge: WeixinJSBridgeLike | null) => {
      if (settled) return
      settled = true
      document.removeEventListener('WeixinJSBridgeReady', handleReady)
      document.removeEventListener('onWeixinJSBridgeReady', handleReady)
      window.clearTimeout(timer)
      resolve(bridge)
    }
    const handleReady = () => finish(getWeixinJSBridge() ?? null)
    const timer = window.setTimeout(() => finish(getWeixinJSBridge() ?? null), timeoutMs)
    document.addEventListener('WeixinJSBridgeReady', handleReady, false)
    document.addEventListener('onWeixinJSBridgeReady', handleReady, false)
  })
}

async function invokeWechatJsapiPayment(payload: Record<string, unknown>, revision: number): Promise<Record<string, unknown>> {
  const bridge = await waitForWeixinJSBridge()
  if (disposed || revision !== checkoutRevision) return {}
  if (!bridge) {
    throw new Error('WECHAT_JSAPI_UNAVAILABLE')
  }
  return new Promise((resolve) => {
    bridge.invoke('getBrandWCPayRequest', payload, (result) => resolve(result || {}))
  })
}

const paymentState = ref<PaymentRecoverySnapshot>(emptyPaymentState())

function persistRecoverySnapshot(snapshot: PaymentRecoverySnapshot) {
  if (typeof window === 'undefined' || !snapshot.orderId) return
  writePaymentRecoverySnapshot(window.localStorage, snapshot, PAYMENT_RECOVERY_STORAGE_KEY)
}

function removeRecoverySnapshot() {
  if (typeof window === 'undefined') return
  clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY)
}

function resetPayment() {
  paymentPhase.value = 'select'
  paymentState.value = emptyPaymentState()
  removeRecoverySnapshot()
}

async function redirectToPaymentResult(state: PaymentRecoverySnapshot): Promise<void> {
  const query: Record<string, string | undefined> = {}
  if (state.orderId > 0) {
    query.order_id = String(state.orderId)
  }
  if (state.outTradeNo) {
    query.out_trade_no = state.outTradeNo
  }
  if (state.resumeToken) {
    query.resume_token = state.resumeToken
  }
  await router.push({
    path: '/payment/result',
    query,
  })
}

function buildWechatOAuthAuthorizeUrl(
  authorizeUrl: string,
  context: { paymentType: string; orderType: OrderType; planId?: number; orderAmount: number },
): string {
  const normalizedUrl = authorizeUrl.trim()
  if (!normalizedUrl || typeof window === 'undefined') {
    return normalizedUrl
  }

  try {
    const targetUrl = new URL(normalizedUrl, window.location.origin)
    const redirectPath = targetUrl.searchParams.get('redirect') || '/purchase'
    const redirectUrl = new URL(redirectPath, window.location.origin)
    const paymentType = normalizeVisibleMethod(context.paymentType) || context.paymentType.trim() || 'wxpay'

    redirectUrl.searchParams.set('payment_type', paymentType)
    redirectUrl.searchParams.set('order_type', context.orderType)

    if (context.planId) {
      redirectUrl.searchParams.set('plan_id', String(context.planId))
    } else {
      redirectUrl.searchParams.delete('plan_id')
    }

    if (context.orderAmount > 0) {
      redirectUrl.searchParams.set('amount', String(context.orderAmount))
    } else {
      redirectUrl.searchParams.delete('amount')
    }

    targetUrl.searchParams.set('redirect', `${redirectUrl.pathname}${redirectUrl.search}`)
    return targetUrl.toString()
  } catch {
    return normalizedUrl
  }
}

function onPaymentDone() {
  leaveSubscriptionCheckout()
  void refreshPaymentSessions().catch(() => {})
  subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
}

async function onPaymentSuccess() {
  const completedPayment = { ...paymentState.value }
  removeRecoverySnapshot()
  authStore.refreshUser()
  if (paymentState.value.orderType === 'subscription') {
    subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
    if (paymentSessionId.value) {
      await refreshPaymentSessions()
      resetPayment()
      return
    }
  }
  await redirectToPaymentResult(completedPayment)
}

function onPaymentSettled() {
  removeRecoverySnapshot()
}

// All checkout data from single API call
const checkout = ref<CheckoutInfoResponse>({
  methods: {}, global_min: 0, global_max: 0,
  plans: [], balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 0, help_text: '', help_image_url: '', stripe_publishable_key: '',
  recharge_bonus_tiers: [], recharge_bonus_mode: 'bonus', recharge_bonus_notice: '',
})

const renderedHelpText = computed(() => DOMPurify.sanitize(
  marked.parse(checkout.value.help_text || '', { async: false, gfm: true, breaks: false }),
))

// 充值赠送活动文案：后台 Markdown 配置，空字符串时金额卡顶部不渲染
const renderedBonusNotice = computed(() => {
  const raw = (checkout.value.recharge_bonus_notice || '').trim()
  if (!raw) return ''
  return DOMPurify.sanitize(marked.parse(raw, { async: false, gfm: true, breaks: true }))
})

// 订阅功能开关（public settings 的 subscription_enabled，opt-out）。关闭后购买页只保留充值：
// 不再渲染「订阅」tab，只剩单个 tab 时顶部切换器也随之隐藏。
const subscriptionEnabled = computed(() => checkout.value.subscription_allowed !== false && resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))

const tabs = computed(() => {
  const result: { key: 'recharge' | 'subscription'; label: string }[] = []
  if (!subscriptionOnly.value && !checkout.value.balance_disabled) result.push({ key: 'recharge', label: t('payment.tabTopUp') })
  if (subscriptionEnabled.value) result.push({ key: 'subscription', label: t('payment.tabSubscribe') })
  return result
})

const tabViews = computed(() => tabs.value.map(({ key, label }) => ({ value: key, label })))
const accountName = computed(() => user.value?.username || user.value?.email || '')
const showsAccount = computed(() => ready.value && activeTab.value === 'recharge' && tabs.value.length > 0 && paymentPhase.value === 'select' && !submitting.value)
/** A chosen plan has a way back to the list it came from. */
const offersPlans = computed(() => ready.value && activeTab.value === 'subscription' && !!selectedPlan.value && paymentPhase.value === 'select')
const showsTabs = computed(() => ready.value && tabs.value.length > 1 && paymentPhase.value === 'select' && !selectedPlan.value && !submitting.value)
/** What a tab shows is its panel, when there are tabs. */
const panel = (key: 'recharge' | 'subscription') => showsTabs.value
  ? { id: `payment-panel-${key}`, role: 'tabpanel', 'aria-labelledby': `payment-tab-${key}` }
  : {}
/** What the page is about when there is nothing to switch between; the header already names the page itself. */
const headTitle = computed(() => {
  if (!ready.value || tabs.value.length === 0) return ''
  if (activeTab.value === 'recharge') return t('payment.tabTopUp')
  if (selectedPlan.value) return selectedSession.value?.plan_name || selectedPlan.value.name
  // Nothing to choose from: the page says so itself.
  return checkout.value.plans.length ? t('payment.selectPlan') : ''
})

// tab 列表随 checkout（balance_disabled）与订阅开关变化。当前 tab 不在列表里时收敛到第一个可用 tab，
// 两个方向都覆盖：关闭订阅 → 回到充值；仅订阅站点重新打开订阅 → 进入订阅。列表为空时模板展示不可用提示。
watch(tabs, (available) => {
  if (available.some((tab) => tab.key === activeTab.value)) return
  const leavingSubscription = activeTab.value === 'subscription'
  activeTab.value = available[0]?.key ?? 'recharge'
  if (leavingSubscription) selectedPlan.value = null
}, { immediate: true })

const visibleMethods = computed(() => getVisibleMethods(checkout.value.methods))
const enabledMethods = computed(() => Object.keys(visibleMethods.value))
const validAmount = computed(() => amount.value ?? 0)
const balanceRechargeMultiplier = computed(() => {
  const multiplier = checkout.value.balance_recharge_multiplier
  return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1
})
// 订阅 CNY 换算汇率（1 USD = X CNY）。0 = 未配置，订阅保持 price 直付（与后端 opt-in 条件严格镜像）。
const subscriptionUsdToCnyRate = computed(() => {
  const rate = checkout.value.subscription_usd_to_cny_rate
  return Number.isFinite(rate) && rate > 0 ? rate : 0
})
const rechargeBonusTiers = computed(() => normalizeRechargeBonusTiers(checkout.value.recharge_bonus_tiers))
const rechargeBonusMode = computed(() => normalizeRechargeBonusMode(checkout.value.recharge_bonus_mode))

/** Up to five plans stand in one row; more fold into full rows. */
const planColumns = computed(() => roomColumns(checkout.value.plans.length, checkout.value.plans.length === 5 ? 5 : 4))

// Check if an amount fits a method's [min, max]. 0 = no limit.
function amountFitsMethod(amt: number, methodType: string): boolean {
  if (amt <= 0) return true
  const ml = visibleMethods.value[methodType]
  if (!ml) return false
  if (ml.single_min > 0 && amt < ml.single_min) return false
  if (ml.single_max > 0 && amt > ml.single_max) return false
  return true
}

// Visible methods decide the amount range shown to users.
const globalMinAmount = computed(() => {
  const limits = Object.values(visibleMethods.value)
  if (limits.length === 0) return 0
  if (limits.some(limit => limit.single_min <= 0)) return 0
  return Math.min(...limits.map(limit => limit.single_min))
})
const globalMaxAmount = computed(() => {
  const limits = Object.values(visibleMethods.value)
  if (limits.length === 0) return 0
  if (limits.some(limit => limit.single_max <= 0)) return 0
  return Math.max(...limits.map(limit => limit.single_max))
})

// Selected method's limits (for validation and error messages)
const selectedLimit = computed(() => visibleMethods.value[selectedMethod.value])
const selectedCurrency = computed(() => normalizePaymentCurrency(selectedLimit.value?.currency))
const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

function currencyFractionDigits(currency: string): number {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

function roundPaymentAmount(value: number, currency: string): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** currencyFractionDigits(currency)
  return Math.round(value * factor) / factor
}

function ceilPaymentAmount(value: number, currency: string): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** currencyFractionDigits(currency)
  return Math.ceil(value * factor) / factor
}

function subscriptionPaymentAmountForCurrency(value: number, currency: string): number {
  const rate = subscriptionUsdToCnyRate.value
  if (rate <= 0 || currency !== DEFAULT_PAYMENT_CURRENCY) return roundPaymentAmount(value, currency)
  return roundPaymentAmount(value * rate, currency)
}

function formatSelectedPaymentAmount(value: number): string {
  return formatPaymentAmount(value, selectedCurrency.value, localeCode.value)
}

function formatSelectedSubscriptionPaymentAmount(value: number): string {
  return formatSelectedPaymentAmount(subscriptionPaymentAmountForCurrency(value, selectedCurrency.value))
}

// 充值优惠：阈值按输入金额命中；赠金模式按到账基数（输入 × 倍率）加赠送，折扣模式按百分比减实付。
// 与后端 quoteRechargeBonus 一致；渠道限额、手续费、实付都按折后基数（payBaseAmount）计算，提交仍发送输入金额。
const bonusQuote = computed(() => quoteRechargeBonus(rechargeBonusTiers.value, validAmount.value, {
  multiplier: balanceRechargeMultiplier.value,
  mode: rechargeBonusMode.value,
  currencyDigits: currencyFractionDigits(selectedCurrency.value),
}))
const payBaseAmount = computed(() => bonusQuote.value.payBase)
const discountAmount = computed(() => roundPaymentAmount(validAmount.value - payBaseAmount.value, selectedCurrency.value))
const creditedAmount = computed(() => bonusQuote.value.credited)
const showBonusRow = computed(() => bonusQuote.value.mode !== 'discount' && bonusQuote.value.bonus > 0)
const showCreditedBalance = computed(() => balanceRechargeMultiplier.value !== 1 || bonusQuote.value.percent > 0)

const methodOptions = computed<PaymentMethodOption[]>(() =>
  enabledMethods.value.map((type) => {
    const ml = visibleMethods.value[type]
    return {
      type,
      display_name: ml?.display_name,
      fee_rate: ml?.fee_rate ?? 0,
      available: ml?.available !== false && amountFitsMethod(payBaseAmount.value, type),
    }
  })
)

const feeRate = computed(() => checkout.value?.recharge_fee_rate ?? 0)
const feeAmount = computed(() =>
  feeRate.value > 0 && payBaseAmount.value > 0
    ? Math.ceil(((payBaseAmount.value * feeRate.value) / 100) * 100) / 100
    : 0
)
const totalAmount = computed(() =>
  feeRate.value > 0 && payBaseAmount.value > 0
    ? Math.round((payBaseAmount.value + feeAmount.value) * 100) / 100
    : payBaseAmount.value
)
/**
 * What one unit of the payment credits, as the balance is shown. The multiplier counts ledger dollars, so it is converted
 * like the credited sum beside it; one yuan for one yuan is no rate and says nothing.
 */
const creditedPerUnit = computed(() => {
  const value = Number(toCny(balanceRechargeMultiplier.value).toFixed(2))
  return !Number.isFinite(value) || balanceRechargeMultiplier.value === 1 || (value === 1 && selectedCurrency.value === 'CNY') ? null : value
})
/** What the sum becomes: only what differs from the figure above and from the total on the button. */
const rechargeFacts = computed<PaymentFact[]>(() => {
  if (validAmount.value <= 0) return []
  const percent = formatRechargeBonusNumber(bonusQuote.value.percent)
  const facts: PaymentFact[] = []
  if (discountAmount.value > 0) facts.push({ key: 'discount', testid: 'recharge-discount-row', label: t('payment.rechargeBonus.discountLabelWithPercent', { percent }), value: `-${formatSelectedPaymentAmount(discountAmount.value)}` })
  if (feeRate.value > 0) facts.push({ key: 'fee', label: `${t('payment.fee')} (${feeRate.value}%)`, value: formatSelectedPaymentAmount(feeAmount.value) })
  if (showBonusRow.value) facts.push({ key: 'bonus', testid: 'recharge-bonus-row', label: t('payment.rechargeBonus.amountLabelWithPercent', { percent }), value: `+${groupReading(`¥${cnyNumber(bonusQuote.value.bonus, 2)}`)}` })
  if (showCreditedBalance.value) facts.push({
    key: 'credited', testid: 'recharge-credited-row', label: t('payment.creditedBalance'), value: groupReading(`¥${cnyNumber(creditedAmount.value, 2)}`),
    note: creditedPerUnit.value != null ? t('payment.rechargeRatePreview', { currency: selectedCurrency.value, usd: formatBalanceRechargeMultiplier(creditedPerUnit.value) }) : undefined,
  })
  return facts
})

const amountError = computed(() => {
  if (validAmount.value <= 0) return ''
  // No method can handle this amount: too little or too much for all of them, or it falls between two of them
  if (!enabledMethods.value.some((m) => amountFitsMethod(payBaseAmount.value, m))) {
    if (globalMinAmount.value > 0 && payBaseAmount.value < globalMinAmount.value) return t('payment.amountTooLow', { min: formatSelectedPaymentAmount(globalMinAmount.value) })
    if (globalMaxAmount.value > 0 && payBaseAmount.value > globalMaxAmount.value) return t('payment.amountTooHigh', { max: formatSelectedPaymentAmount(globalMaxAmount.value) })
    return t('payment.amountNoMethod')
  }
  // Selected method can't handle this amount (but others can)
  const ml = selectedLimit.value
  if (ml) {
    if (ml.single_min > 0 && payBaseAmount.value < ml.single_min) return t('payment.amountTooLow', { min: formatSelectedPaymentAmount(ml.single_min) })
    if (ml.single_max > 0 && payBaseAmount.value > ml.single_max) return t('payment.amountTooHigh', { max: formatSelectedPaymentAmount(ml.single_max) })
  }
  return ''
})

const canSubmit = computed(() =>
  validAmount.value > 0
    && amountFitsMethod(payBaseAmount.value, selectedMethod.value)
    && selectedLimit.value?.available !== false
)

const subscriptionPaymentDue = computed(() => selectedSession.value
  ? checkoutQuote.value?.next_amount ?? 0
  : checkoutQuote.value ? checkoutQuote.value.total_cents / 100 : subTotalAmount.value)

const subPaymentAmount = computed(() => {
  const price = selectedPlan.value?.price ?? 0
  return selectedPlan.value?.fixed_price_cny || subscriptionPaymentAmountForCurrency(price, selectedCurrency.value)
})

const subFeeAmount = computed(() => {
  if (selectedPlan.value?.fixed_price_cny || feeRate.value <= 0 || subPaymentAmount.value <= 0) return 0
  return ceilPaymentAmount((subPaymentAmount.value * feeRate.value) / 100, selectedCurrency.value)
})

const subTotalAmount = computed(() => {
  if (selectedPlan.value?.fixed_price_cny || feeRate.value <= 0 || subPaymentAmount.value <= 0) return subPaymentAmount.value
  return roundPaymentAmount(subPaymentAmount.value + subFeeAmount.value, selectedCurrency.value)
})

const subscriptionCurrency = computed(() => selectedSession.value?.currency || (selectedPlan.value?.fixed_price_cny ? 'CNY' : selectedCurrency.value))
function formatSubscriptionAmount(value: number): string {
  return formatPaymentAmount(value, subscriptionCurrency.value, localeCode.value)
}

function subscriptionTotalAmountForCurrency(value: number, currency: string): number {
  const paymentAmount = subscriptionPaymentAmountForCurrency(value, currency)
  if (feeRate.value <= 0 || paymentAmount <= 0) return paymentAmount
  const fee = ceilPaymentAmount((paymentAmount * feeRate.value) / 100, currency)
  return roundPaymentAmount(paymentAmount + fee, currency)
}

// Subscription-specific: method options based on gateway pay amount
const subMethodOptions = computed<PaymentMethodOption[]>(() => {
  const price = selectedPlan.value?.price ?? 0
  return enabledMethods.value.map((type) => {
    const ml = visibleMethods.value[type]
    const currency = normalizePaymentCurrency(ml?.currency)
    const due = selectedSession.value
      ? checkoutQuote.value?.next_amount ?? subscriptionInstallmentRemaining.value
      : selectedPlan.value?.fixed_price_cny || subscriptionTotalAmountForCurrency(price, currency)
    return {
      type,
      display_name: ml?.display_name,
      fee_rate: ml?.fee_rate ?? 0,
      available: ml?.available !== false
        && (!selectedPlan.value?.fixed_price_cny || currency === 'CNY')
        && (!selectedSession.value || currency === selectedSession.value.currency)
        && amountFitsMethod(due, type),
    }
  })
})

const canSubmitSubscription = computed(() =>
  selectedPlan.value !== null
    && sessionsLoaded.value && !!checkoutQuote.value && !quoteLoading.value && !quoteError.value
    && (!selectedSession.value ? !hasPlatformSubscription(selectedPlan.value) : canContinueLegacyBill.value)
    && !sessionHasPendingOrder.value
    && subscriptionPaymentDue.value > 0
    && Number.isFinite(subscriptionPaymentDue.value)
    && (!selectedPlan.value?.fixed_price_cny || selectedCurrency.value === 'CNY')
    && amountFitsMethod(subscriptionPaymentDue.value, selectedMethod.value)
    && selectedLimit.value?.available !== false
)

watch(subMethodOptions, (options) => {
  if (!selectedPlan.value || options.some(option => option.type === selectedMethod.value && option.available)) return
  const available = options.find(option => option.available)
  if (available) selectedMethod.value = available.type
})

// Auto-switch to first available method when current selection can't handle the amount
watch(() => [payBaseAmount.value, selectedMethod.value] as const, ([amt, method]) => {
  if (amt <= 0 || amountFitsMethod(amt, method)) return
  const available = enabledMethods.value.find((m) => amountFitsMethod(amt, m))
  if (available) selectedMethod.value = available
})

// Renewal modal state
const showRenewalModal = ref(false)
const renewGroupId = ref<number | null>(null)
const renewalPlans = computed(() => {
  if (renewGroupId.value == null) return []
  return checkout.value.plans.filter(p => p.group_id === renewGroupId.value)
})

const planValiditySuffix = computed(() => {
  if (!selectedPlan.value) return ''
  return validitySuffixOf(selectedPlan.value, t)
})

const renewalColumns = computed(() => roomColumns(renewalPlans.value.length, 3))

const creatingFacts = computed<PaymentFact[]>(() => [
  { key: 'due', label: t('payment.paymentAmount'), value: selectedPlan.value ? formatSubscriptionAmount(subscriptionPaymentDue.value) : formatSelectedPaymentAmount(totalAmount.value) },
  { key: 'method', label: t('payment.paymentMethod'), value: selectedLimit.value?.display_name || t(`payment.methods.${selectedMethod.value}`, selectedMethod.value), words: true },
])
const planPrice = computed(() => formatSubscriptionAmount(selectedSession.value?.target_amount ?? (checkoutQuote.value ? checkoutQuote.value.total_cents / 100 : subTotalAmount.value)))
/** What makes up the price, or what is left of it. */
const planFacts = computed<PaymentFact[]>(() => {
  const plan = selectedPlan.value
  if (!plan) return []
  if (selectedSession.value) return [
    { key: 'paid', label: t('purchase.installment.paid'), value: formatSubscriptionAmount(selectedSession.value.paid_amount) },
    { key: 'remaining', label: t('purchase.installment.remaining'), value: formatSubscriptionAmount(subscriptionInstallmentRemaining.value) },
  ]
  if (feeRate.value <= 0 || plan.price <= 0 || plan.fixed_price_cny) return []
  return [
    { key: 'base', label: t('payment.orders.amount'), value: formatSelectedPaymentAmount(subPaymentAmount.value) },
    { key: 'fee', label: `${t('payment.fee')} (${feeRate.value}%)`, value: formatSelectedPaymentAmount(subFeeAmount.value) },
  ]
})
/** The one thing to know before (or instead of) paying. */
const billSentence = computed(() => {
  const session = selectedSession.value
  if (!session) {
    if (hasPlatformSubscription(selectedPlan.value)) return t('payment.platformSubscriptionActive')
    return t(subMethodOptions.value.some(method => method.available) ? 'payment.oneTimeSubscription' : 'payment.amountNoMethod')
  }
  if (session.status === 'CANCELLING') return t('payment.cancellationChecking')
  if (session.status === 'CANCELLED') return t('payment.qr.cancelled')
  if (session.status === 'FULFILLED') return t('purchase.installment.allocated')
  if (['PAID', 'ALLOCATION_FAILED'].includes(session.status || '')) return t('purchase.installment.awaitingAllocation')
  if (sessionHasPendingOrder.value) return t(checkoutQuote.value?.pending_order?.checking ? 'purchase.bill.checking' : 'purchase.installment.pending')
  return ''
})

async function cancelPendingSubscription() {
  const sessionId = paymentSessionId.value
  if (!sessionId || cancellingBill.value) return
  const revision = checkoutRevision
  cancellingBill.value = true
  try {
    await paymentAPI.cancelSubscriptionSession(sessionId)
    paymentSessions.value = paymentSessions.value.map(bill => bill.id === sessionId ? { ...bill, status: 'CANCELLED' } : bill)
    if (!disposed && revision === checkoutRevision) leaveSubscriptionCheckout()
  } catch (error: unknown) {
    if (!disposed && revision === checkoutRevision) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
  } finally { cancellingBill.value = false }
}

function leaveSubscriptionCheckout() {
  checkoutRevision++
  quoteRevision++
  stopSessionRefresh()
  resetPayment()
  selectedPlan.value = null
  paymentSessionId.value = null
  checkoutQuote.value = null
  quoteError.value = ''
  quoteLoading.value = false
  submitting.value = false
  showRenewalModal.value = false
}

function goToDashboard() {
  leaveSubscriptionCheckout()
  void router.push('/dashboard')
}

function hasPlatformSubscription(plan: SubscriptionPlan | null): boolean {
  return !!plan && hasActivePlatformSubscription(plan, activeSubscriptions.value)
}

function selectPlan(plan: SubscriptionPlan) {
  if (hasPlatformSubscription(plan)) { appStore.showInfo(t('payment.platformSubscriptionActive')); return }
  leaveSubscriptionCheckout()
  selectedPlan.value = plan
  paymentSessionId.value = paymentSessions.value.find(s => s.plan_id === plan.id && isOpenSubscriptionBill(s))?.id || null
  errorMessage.value = ''
}

function selectPlanFromModal(plan: SubscriptionPlan) {
  closeRenewalModal()
  selectPlan(plan)
}

function closeRenewalModal() {
  showRenewalModal.value = false
  renewGroupId.value = null
}

async function handleSubmitRecharge() {
  if (!canSubmit.value || submitting.value) return
  await createOrder(validAmount.value, 'balance')
}

async function confirmSubscribe() {
  if (!selectedPlan.value || !canSubmitSubscription.value || submitting.value) return
  await createOrder(subscriptionPaymentDue.value, 'subscription', selectedPlan.value.id)
}

async function createOrder(orderAmount: number, orderType: OrderType, planId?: number, options: CreateOrderOptions = {}) {
  const revision = checkoutRevision
  let originalRequest: CreateOrderRequest | undefined
  submitting.value = true
  errorMessage.value = ''
  errorHintMessage.value = ''
  const requestType = normalizeVisibleMethod(options.paymentType || selectedMethod.value) || options.paymentType || selectedMethod.value
  try {
    const payload = buildCreateOrderPayload({
      amount: orderAmount,
      paymentType: requestType,
      orderType,
      planId,
      paymentSessionId: orderType === 'subscription' && canContinueLegacyBill.value ? paymentSessionId.value || undefined : undefined,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      isMobile: isMobileDevice(),
      isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
      forceQRCode: !!(checkout.value.alipay_force_qrcode && normalizeVisibleMethod(requestType) === 'alipay'),
      mobilePrecreateDeepLink: checkout.value.alipay_mobile_precreate_deep_link === true,
    })
    if (options.openid) {
      payload.openid = options.openid
    }
    if (options.wechatResumeToken) {
      payload.wechat_resume_token = options.wechatResumeToken
    }

    if (orderType === 'subscription') {
      if (!checkoutQuote.value) return
      payload.expected_total_cents = checkoutQuote.value.total_cents
      const fingerprint = JSON.stringify(payload)
      if (!subscriptionRequest || subscriptionRequest.fingerprint !== fingerprint) subscriptionRequest = {fingerprint, key: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}
      payload.request_key = subscriptionRequest.key
    }
    originalRequest = { ...payload }
    const result = await paymentStore.createOrder(payload) as CreateOrderResult & { resume_token?: string }
    if (disposed || revision !== checkoutRevision) return
    if (orderType === 'subscription') subscriptionRequest = null
    if (orderType === 'subscription' && result.payment_session_id) {
      paymentSessionId.value = result.payment_session_id
      await refreshPaymentSessions().catch(() => {})
      if (disposed || revision !== checkoutRevision) return
    }
    const openWindow = (url: string) => {
      const win = window.open(url, 'paymentPopup', getPaymentPopupFeatures())
      if (!win || win.closed) {
        window.location.href = url
      }
    }
    const visibleMethod = normalizeVisibleMethod(requestType) || requestType
    // When user clicks the dedicated Stripe button, leave method blank so the
    // landing page renders Stripe's full Payment Element (card/link/alipay/wxpay).
    const stripeMethod = visibleMethod === 'stripe'
      ? ''
      : visibleMethod === 'wxpay' ? 'wechat_pay' : 'alipay'
    const stripeRouteUrl = result.client_secret && visibleMethod !== 'airwallex'
      ? router.resolve({
        path: '/payment/stripe',
        query: {
          order_id: String(result.order_id),
          method: stripeMethod || undefined,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const airwallexRouteUrl = result.client_secret && result.intent_id
      ? router.resolve({
        path: '/payment/airwallex',
        query: {
          order_id: String(result.order_id),
          out_trade_no: result.out_trade_no || undefined,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const decision = decidePaymentLaunch(result, {
      visibleMethod,
      orderType,
      isMobile: isMobileDevice(),
      isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
      forceQRCode: !!(checkout.value.alipay_force_qrcode && visibleMethod === 'alipay'),
      mobilePrecreateDeepLink: checkout.value.alipay_mobile_precreate_deep_link === true,
      stripePopupUrl: stripeRouteUrl,
      stripeRouteUrl,
      airwallexRouteUrl,
    })

    if (decision.kind === 'wechat_oauth' && decision.oauth?.authorize_url) {
      window.location.href = buildWechatOAuthAuthorizeUrl(decision.oauth.authorize_url, {
        paymentType: visibleMethod,
        orderType,
        planId,
        orderAmount,
      })
      return
    }

    if (decision.kind === 'unhandled') {
      applyScenarioError({ reason: 'UNHANDLED_PAYMENT_SCENARIO' }, visibleMethod)
      return
    }

    paymentState.value = decision.paymentState
    paymentPhase.value = 'paying'
    persistRecoverySnapshot(decision.recovery)

    if (decision.kind === 'stripe_popup') {
      openWindow(decision.paymentState.payUrl)
      return
    }
    if (decision.kind === 'stripe_route') {
      window.location.href = decision.paymentState.payUrl
      return
    }
    if (decision.kind === 'airwallex_route') {
      window.location.href = decision.paymentState.payUrl
      return
    }
    if (decision.kind === 'wechat_jsapi' && decision.jsapi) {
      try {
        const jsapiResult = await invokeWechatJsapiPayment(decision.jsapi as Record<string, unknown>, revision)
        if (disposed || revision !== checkoutRevision) return
        const errMsg = String(jsapiResult.err_msg || '').toLowerCase()
        if (errMsg.includes('cancel')) {
          appStore.showInfo(t('payment.qr.cancelled'))
          resetPayment()
        } else if (errMsg && !errMsg.includes('ok')) {
          resetPayment()
          const fallbackApplied = await attemptMobileQrFallback(
            { reason: 'WECHAT_JSAPI_FAILED', message: errMsg },
            {
              orderAmount,
              orderType,
              planId,
              paymentType: visibleMethod,
              attempted: options.mobileQrFallbackAttempted === true,
              originalRequest,
              revision,
            },
          )
          if (!fallbackApplied) {
            applyScenarioError({ reason: 'WECHAT_JSAPI_FAILED', message: errMsg }, visibleMethod)
          }
        } else {
          const resultState = { ...decision.paymentState }
          resetPayment()
          await redirectToPaymentResult(resultState)
        }
      } catch (err: unknown) {
        if (disposed || revision !== checkoutRevision) return
        resetPayment()
        const fallbackApplied = await attemptMobileQrFallback(err, {
          orderAmount,
          orderType,
          planId,
          paymentType: visibleMethod,
          attempted: options.mobileQrFallbackAttempted === true,
          originalRequest,
          revision,
        })
        if (!fallbackApplied) {
          throw err
        }
      }
      return
    }
    if (decision.kind === 'redirect_waiting' && decision.paymentState.payUrl) {
      if (isMobileDevice()) {
        window.location.href = decision.paymentState.payUrl
        return
      }
      openWindow(decision.paymentState.payUrl)
    }
  } catch (err: unknown) {
    if (disposed || revision !== checkoutRevision) return
    const apiErr = err as Record<string, unknown>
    if (orderType === 'subscription') {
      await refreshPaymentSessions().catch(() => { sessionsError.value = t('purchase.bill.loadFailed') })
      if (disposed || revision !== checkoutRevision) return
      if (selectedPlan.value) paymentSessionId.value = paymentSessions.value.find(s => s.plan_id === selectedPlan.value?.id && isOpenSubscriptionBill(s))?.id || null
    }
    if (apiErr.reason === 'TOO_MANY_PENDING') {
      const metadata = apiErr.metadata as Record<string, unknown> | undefined
      errorMessage.value = t('payment.errors.tooManyPending', { max: metadata?.max || '' })
      errorHintMessage.value = ''
    } else if (apiErr.reason === 'SUBSCRIPTION_PLATFORM_ALREADY_ACTIVE') {
      errorMessage.value = t('payment.platformSubscriptionActive')
      errorHintMessage.value = ''
    } else if (apiErr.reason === 'CANCEL_RATE_LIMITED') {
      errorMessage.value = t('payment.errors.cancelRateLimited')
      errorHintMessage.value = ''
    } else if (await attemptMobileQrFallback(err, {
      orderAmount,
      orderType,
      planId,
      paymentType: requestType,
      attempted: options.mobileQrFallbackAttempted === true,
      originalRequest,
      revision,
    })) {
      return
    } else {
      const handled = applyScenarioError(
        err,
        normalizeVisibleMethod(options.paymentType || selectedMethod.value) || selectedMethod.value,
      )
      if (!handled) {
        errorMessage.value = extractI18nErrorMessage(err, t, 'payment.errors', extractApiErrorMessage(err, t('payment.result.failed')))
        errorHintMessage.value = ''
      }
      if (handled) {
        return
      }
    }
    appStore.showError(buildPaymentErrorToastMessage(errorMessage.value, errorHintMessage.value))
  } finally {
    if (revision === checkoutRevision) submitting.value = false
  }
}

interface MobileQrFallbackContext {
  orderAmount: number
  orderType: OrderType
  planId?: number
  paymentType: string
  attempted: boolean
  originalRequest?: CreateOrderRequest
  revision: number
}

function shouldFallbackToDesktopQr(err: unknown, paymentMethod: string, attempted: boolean): boolean {
  if (attempted || !isMobileDevice()) {
    return false
  }

  const normalizedMethod = normalizeVisibleMethod(paymentMethod) || paymentMethod
  const reason = typeof err === 'object' && err && 'reason' in err && typeof err.reason === 'string'
    ? err.reason
    : ''
  const message = err instanceof Error
    ? err.message
    : (typeof err === 'object' && err && 'message' in err && typeof err.message === 'string'
      ? err.message
      : '')
  const normalizedMessage = message.toLowerCase()

  if (normalizedMethod === 'wxpay') {
    return reason === 'WECHAT_H5_NOT_AUTHORIZED'
      || reason === 'WECHAT_PAYMENT_MP_NOT_CONFIGURED'
      || reason === 'WECHAT_JSAPI_FAILED'
      || reason === 'PAYMENT_GATEWAY_ERROR'
      || reason === 'UNHANDLED_PAYMENT_SCENARIO'
      || normalizedMessage.includes('weixinjsbridge is unavailable')
      || normalizedMessage.includes('wechat_jsapi_unavailable')
  }

  if (normalizedMethod === 'alipay') {
    return reason === 'PAYMENT_GATEWAY_ERROR' || reason === 'UNHANDLED_PAYMENT_SCENARIO'
  }

  return false
}

async function attemptMobileQrFallback(err: unknown, context: MobileQrFallbackContext): Promise<boolean> {
  if (disposed || context.revision !== checkoutRevision || !shouldFallbackToDesktopQr(err, context.paymentType, context.attempted)) {
    return false
  }

  const revision = context.revision
  try {
    const visibleMethod = normalizeVisibleMethod(context.paymentType) || context.paymentType
    const payload = buildCreateOrderPayload({
      amount: context.orderAmount,
      paymentType: visibleMethod,
      orderType: context.orderType,
      planId: context.planId,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      isMobile: false,
      isWechatBrowser: false,
      paymentSessionId: context.originalRequest?.payment_session_id,
    })
    if (context.orderType === 'subscription') {
      if (!context.originalRequest?.request_key || context.originalRequest.expected_total_cents == null) return false
      payload.expected_total_cents = context.originalRequest.expected_total_cents
      // A desktop launch is a distinct attempt, anchored to the original quote
      // and bill, not an unrelated purchase or a replay of a JSAPI response.
      payload.request_key = `${context.originalRequest.request_key}:qr`
    }
    const result = await paymentStore.createOrder(payload) as CreateOrderResult & { resume_token?: string }
    if (disposed || revision !== checkoutRevision) return false
    const stripeMethod = visibleMethod === 'wxpay' ? 'wechat_pay' : 'alipay'
    const stripeRouteUrl = result.client_secret
      ? router.resolve({
        path: '/payment/stripe',
        query: {
          order_id: String(result.order_id),
          method: stripeMethod,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const decision = decidePaymentLaunch(result, {
      visibleMethod,
      orderType: context.orderType,
      isMobile: false,
      isWechatBrowser: false,
      stripePopupUrl: stripeRouteUrl,
      stripeRouteUrl,
    })

    if (decision.kind !== 'qr_waiting' || !decision.paymentState.qrCode) {
      return false
    }

    errorMessage.value = ''
    errorHintMessage.value = ''
    paymentState.value = decision.paymentState
    paymentPhase.value = 'paying'
    persistRecoverySnapshot(decision.recovery)
    appStore.showWarning(t('payment.errors.mobilePaymentFallbackToQr'))
    return true
  } catch {
    return false
  }
}

function applyScenarioError(err: unknown, paymentMethod: string): boolean {
  const descriptor = describePaymentScenarioError(err, {
    paymentMethod,
    isMobile: isMobileDevice(),
    isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
  })
  if (!descriptor) {
    errorMessage.value = ''
    errorHintMessage.value = ''
    return false
  }
  errorMessage.value = t(descriptor.messageKey)
  errorHintMessage.value = descriptor.hintKey ? t(descriptor.hintKey) : ''
  appStore.showError(buildPaymentErrorToastMessage(errorMessage.value, errorHintMessage.value))
  return true
}

async function resumeWechatPaymentFromQuery() {
  const resume = parseWechatResumeRoute(route.query, checkout.value.plans, validAmount.value)
  if (!resume) {
    return
  }

  selectedMethod.value = resume.paymentType
  if (resume.orderType === 'balance' && resume.orderAmount > 0) {
    amount.value = resume.orderAmount
  }
  if (resume.orderType === 'subscription' && resume.planId) {
    selectedPlan.value = checkout.value.plans.find(plan => plan.id === resume.planId) ?? null
  }

  if (resume.orderType === 'subscription') await refreshCheckoutQuote()
  await router.replace({ path: route.path, query: stripWechatResumeQuery(route.query) })

  if (resume.wechatResumeToken) {
    await createOrder(0, resume.orderType, resume.planId, {
      wechatResumeToken: resume.wechatResumeToken,
      paymentType: resume.paymentType,
      isResume: true,
    })
    return
  }

  if (resume.orderAmount > 0 && resume.openid) {
    await createOrder(resume.orderAmount, resume.orderType, resume.planId, {
      openid: resume.openid,
      paymentType: resume.paymentType,
      isResume: true,
    })
  }
}

async function loadCheckout() {
  const revision = checkoutRevision
  loading.value = true
  checkoutFailed.value = false
  try {
    const res = await paymentAPI.getCheckoutInfo().catch((error: unknown) => {
      checkoutFailed.value = true
      throw error
    })
    if (disposed || revision !== checkoutRevision) return
    checkout.value = res.data
    try {
      await refreshPaymentSessions()
    } catch {
      sessionsError.value = t('purchase.bill.loadFailed')
    }
    if (disposed || revision !== checkoutRevision) return
    if (subscriptionOnly.value && !selectedPlan.value && checkout.value.plans.length === 1 && user.value?.role !== 'admin') {
      selectedPlan.value = checkout.value.plans[0]!
      paymentSessionId.value = paymentSessions.value.find(item => item.plan_id === selectedPlan.value?.id && isOpenSubscriptionBill(item))?.id || null
    }
    if (subscriptionEnabled.value) {
      await loadHistory()
      await subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
    }
    if (disposed || revision !== checkoutRevision) return
    if (enabledMethods.value.length) {
      const order: readonly string[] = METHOD_ORDER
      const sorted = [...enabledMethods.value].sort((a, b) => {
        const ai = order.indexOf(a)
        const bi = order.indexOf(b)
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
      })
      selectedMethod.value = sorted[0]
    }
    if (typeof window !== 'undefined') {
      if (hasWechatResumeQuery(route.query)) {
        removeRecoverySnapshot()
      }
      const routeResumeToken = typeof route.query.resume_token === 'string'
        ? route.query.resume_token
        : typeof route.query.wechat_resume_token === 'string'
          ? route.query.wechat_resume_token
          : undefined
      const restored = readPaymentRecoverySnapshot(
        window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY),
        { resumeToken: routeResumeToken },
      )
      if (restored && restored.orderType !== 'subscription') {
        paymentState.value = restored
        paymentPhase.value = 'paying'
        const restoredMethod = normalizeVisibleMethod(restored.paymentType)
          || (visibleMethods.value[restored.paymentType] ? restored.paymentType : '')
        if (restoredMethod) {
          selectedMethod.value = restoredMethod
        }
      } else {
        removeRecoverySnapshot()
      }
    }
    await refreshCheckoutQuote()
    if (disposed || revision !== checkoutRevision) return
    await resumeWechatPaymentFromQuery()
    if (disposed || revision !== checkoutRevision) return
    // balance_disabled → the tabs watcher above moves activeTab to the subscription tab (when enabled).
    // Handle renewal navigation: ?tab=subscription&group=123 (ignored when subscriptions are disabled)
    if (route.query.tab === 'subscription' && subscriptionEnabled.value) {
      activeTab.value = 'subscription'
      if (route.query.group) {
        const groupId = Number(route.query.group)
        const groupPlans = checkout.value.plans.filter(p => p.group_id === groupId)
        if (groupPlans.length === 1) {
          selectPlan(groupPlans[0])
        } else if (groupPlans.length > 1) {
          renewGroupId.value = groupId
          showRenewalModal.value = true
        }
      }
    }
  } catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  finally { loading.value = false }
  // Fetch active subscriptions (uses cache, non-blocking); skipped when the subscription feature is off
  if (subscriptionEnabled.value) {
    subscriptionStore.fetchActiveSubscriptions().catch(() => {})
  }
}
onMounted(loadCheckout)
</script>

<style scoped>
/* The two ends of the head are as wide as they may be, so a long name is read whole and the title keeps the axis. On a
   phone they share a line, and the title stands under them, over what it names. */
.pay-head { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: var(--ag-gap-group); }
:root body .pay-way:not(#ag) { min-height: var(--ag-control); font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); text-align: start; }
@media (max-width: 767px) {
  .pay-head { grid-template-columns: auto minmax(0, 1fr); row-gap: 0; }
  .pay-head > span { display: none; }
  .pay-head > h3 { grid-row: 2; min-height: 0; margin-top: var(--ag-space-03); }
}
/* Whose balance: its name after its caption, on the line of the way out. */
.pay-account { display: flex; align-items: baseline; gap: var(--ag-gap-icon); min-width: 0; margin: 0; }
:root body .pay-account > span:not(#ag) { flex: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .pay-account > strong:not(#ag) { min-width: 0; overflow: hidden; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-overflow: ellipsis; white-space: nowrap; }
/* No pointer reads the rest on a phone: a name that does not fit beside its label stands under it, whole. */
@media (max-width: 767px) {
  .pay-account { flex-wrap: wrap; justify-content: flex-end; gap: 0 var(--ag-gap-icon); text-align: end; }
  :root body .pay-account > strong:not(#ag) { white-space: normal; overflow-wrap: anywhere; }
}
.pay-notice { padding: var(--ag-space-04) var(--ag-space-06); text-align: center; text-wrap: balance; }
.pay-notice :deep(:is(ul, ol)) { list-style: none; margin: 0; padding: 0; }
.pay-notice :deep(p) { margin: 0; }
:root body .pay-sentence:not(#ag) { max-width: min(60ch, calc(100% - 4 * var(--ag-space-05))); margin: 0; font-size: var(--ag-type-reading); font-weight: 600; line-height: var(--ag-lead-reading); text-wrap: balance; overflow-wrap: anywhere; }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold. */
@media (min-width: 768px) { :root body .pay-sentence:not(#ag) { word-break: keep-all; } }
/* Nothing to say: it stays ready to be read out, and takes no line. */
.pay-sentence:empty { position: absolute; }

.pay-plans { align-items: stretch; }
:root body .pay-active:not(#ag) { gap: var(--ag-space-02); }
:root body .pay-active > strong:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .pay-active > span:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }

/* Bills and payments: records of one line. The first word flush left, the sum flush right, the rest centred. */
.pay-rows { margin: 0; padding: 0; list-style: none; }
.pay-rows > li + li { border-top: 1px solid var(--ag-wall) !important; }
/* Under a title the list begins with a line, like every list. */
.ag-form-bare > .pay-rows { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .pay-row:not(#ag) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) minmax(var(--ag-space-13), 1fr); align-items: center; gap: 0 var(--ag-space-03); width: 100%; min-height: var(--ag-row-list); padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; font-variant-numeric: tabular-nums; }
.pay-row > * { min-width: 0; overflow-wrap: anywhere; }
:root body .pay-row > :first-child:not(#ag) { font-weight: 600; text-align: left; }
:root body .pay-row > :last-child:not(#ag) { font-weight: 600; text-align: right; }
/* A state speaks the row's size, as in a table. */
:root body .pay-row > .badge:not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
:root body button.pay-row:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body button.pay-row:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: -4px; }
@media (max-width: 767px) {
  :root body .pay-row:not(#ag) { grid-template-columns: minmax(0, 1fr) auto; gap: var(--ag-space-02) var(--ag-space-03); padding: var(--ag-space-04) var(--ag-space-05); text-align: left; }
  /* The name and the sum, the number and the state, then the date on a line of its own. */
  .pay-row > :last-child { grid-row: 1; grid-column: 2; }
  .pay-row > :nth-child(2) { grid-row: 2; grid-column: 1; }
  :root body .pay-row > :nth-child(4):not(#ag) { grid-row: 2; grid-column: 2; justify-self: end; text-align: right; }
  .pay-row > :nth-child(3) { grid-row: 3; grid-column: 1 / -1; }
}
:root body .pay-foot:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* A caption is a word beside a figure: on a phone a sentence has the reading size. */
@media (max-width: 767px) { :root body .pay-words:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
.pay-help-image { height: 160px; max-width: 100%; object-fit: contain; cursor: zoom-in; }
.pay-help-words { width: fit-content; max-width: min(100%, 72ch); overflow-x: auto; text-align: left; }
/* The operator's words stand beside the payment: their headings are a section's, never louder than the page's own. */
:root body .pay-help-words:not(#ag) :deep(:is(h1, h2, h3, h4)) { margin: var(--ag-space-05) 0 var(--ag-space-03); font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); }
.pay-help-words :deep(> :first-child) { margin-top: 0 !important; }
.pay-help-words :deep(> :last-child) { margin-bottom: 0 !important; }
.pay-help-large { max-width: 90vw; max-height: 85vh; object-fit: contain; cursor: zoom-out; }
</style>
