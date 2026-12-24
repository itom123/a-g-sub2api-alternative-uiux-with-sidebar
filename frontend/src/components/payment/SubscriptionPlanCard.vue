<template>
  <!-- One plan to buy. A limit that any plan of the list has is a row in all of them, so they can be compared. -->
  <PlanRoom :name="plan.name" :facts="facts" :features="features">
    <p>{{ pLabel }}</p>
    <strong :style="{ '--ag-digits': Math.max(...peers.map(peer => priceOf(peer).length)) }">{{ priceOf(plan) }}</strong>
    <p>CNY / {{ validitySuffix }}</p>
    <p v-if="beside.some(hasOriginalPrice)" data-testid="plan-original-price"><template v-if="hasOriginalPrice(plan)"><s>{{ groupReading(`¥${cnyNumber(plan.original_price ?? 0)}`) }} CNY</s> <b>{{ discountText }}</b></template></p>
    <p v-if="description" data-note>{{ description }}</p>
    <template #floor>
      <button type="button" class="btn btn-secondary" :disabled="hasPlatformSubscription" :title="hasPlatformSubscription ? t('payment.platformSubscriptionActive') : undefined" @click="!hasPlatformSubscription && emit('select', plan)">
        {{ hasPlatformSubscription ? t('payment.planCard.subscribed') : t('payment.subscribeNow') }}
      </button>
    </template>
  </PlanRoom>
</template>

<script setup lang="ts">
import { subscriptionWeeklyCopy } from '@/utils/subscriptionDisplay'
import { cnyNumber, groupReading } from '@/utils/currency'

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionPlan } from '@/types/payment'
import type { UserSubscription } from '@/types'
import { useAppStore } from '@/stores/app'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import PlanRoom, { type PlanFact } from './PlanRoom.vue'
import { planValiditySuffix } from './validity'
import { hasActivePlatformSubscription } from '@/views/user/subscriptionCheckout'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{
  plan: SubscriptionPlan
  /** Every plan of the list this one stands in, itself included: they decide which rows there are. */
  siblings?: SubscriptionPlan[]
  /** The plans of its row, itself included, when the list has several: a blank line keeps level with these alone. */
  row?: SubscriptionPlan[]
  activeSubscriptions?: UserSubscription[]
}>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan] }>()
const { t } = useI18n()
const appStore = useAppStore()

const peers = computed(() => props.siblings?.length ? props.siblings : [props.plan])
const beside = computed(() => props.row?.length ? props.row : peers.value)
const priceOf = (plan: SubscriptionPlan) => groupReading(`¥${plan.fixed_price_cny != null ? Number(plan.fixed_price_cny).toFixed(2) : cnyNumber(plan.price)}`)
const featuresOf = (plan: SubscriptionPlan) => (plan.features ?? []).map(subscriptionWeeklyCopy).filter(Boolean)
/** As many rows as the plan beside it with the most features has; the missing ones stay blank. */
const features = computed(() => {
  const own = featuresOf(props.plan)
  return Array.from({ length: Math.max(...beside.value.map(plan => featuresOf(plan).length)) }, (_, index) => own[index])
})
const description = computed(() => subscriptionWeeklyCopy(props.plan.description))
const hasPlatformSubscription = computed(() => hasActivePlatformSubscription(props.plan, props.activeSubscriptions ?? []))
const pLabel = computed(() => platformLabel(props.plan.group_platform || ''))
const validitySuffix = computed(() => planValiditySuffix(props.plan, t))

const hasOriginalPrice = (plan: SubscriptionPlan) => Boolean(plan.original_price && plan.fixed_price_cny == null)
const discountText = computed(() => {
  if (!props.plan.original_price || props.plan.original_price <= 0) return ''
  const pct = Math.round((1 - props.plan.price / props.plan.original_price) * 100)
  return pct > 0 ? `-${pct}%` : ''
})

const MODEL_SCOPE_LABELS: Record<string, string> = {
  claude: 'Claude',
  gemini_text: 'Gemini',
  gemini_image: 'Imagen',
}
function modelScopes(plan: SubscriptionPlan): string[] {
  if (plan.group_platform !== 'antigravity') return []
  return (plan.supported_model_scopes ?? []).map(s => MODEL_SCOPE_LABELS[s] || s)
}

/** The limits, in one order for every plan. What a neighbour has and this plan has not reads as a dash. */
const facts = computed<PlanFact[]>(() => {
  const { plan } = props
  const rate = plan.rate_multiplier ?? 1
  const rows: PlanFact[] = [{ key: 'rate', label: t('payment.planCard.rate'), value: `×${Number(rate.toPrecision(10))}` }]
  if (peers.value.some(hasPeakRate)) rows.push({ key: 'peak', label: t('payment.planCard.peakRate'), value: formatPeakRateWindow(plan, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)) || '—' })
  if (peers.value.some(peer => peer.weekly_limit_usd != null)) rows.push({ key: 'weekly', label: t('payment.planCard.weeklyLimit'), value: plan.weekly_limit_usd ? groupReading(`¥${cnyNumber(plan.weekly_limit_usd, 0)}`) : t('payment.planCard.unlimited') })
  if (peers.value.some(peer => modelScopes(peer).length)) rows.push({ key: 'models', label: t('payment.planCard.models'), value: modelScopes(plan).join(' · ') || '—' })
  return rows
})
</script>
