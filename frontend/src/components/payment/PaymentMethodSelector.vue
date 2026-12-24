<template>
  <!-- The ways to pay, one room each: the wallet's own mark and its name. A single way is a fact, not a choice. -->
  <div class="ag-rooms" data-pair role="group" :aria-label="t('payment.paymentMethod')" data-testid="payment-method-grid" :style="{ '--ag-rooms': columns }">
    <component
      :is="sortedMethods.length > 1 ? PaymentChoice : 'p'"
      v-for="(method, index) in sortedMethods"
      :key="method.type"
      class="min-w-0"
      :class="{ 'pay-method-only': sortedMethods.length === 1 }"
      :title="methodLabel(method)"
      v-bind="sortedMethods.length > 1 ? { pressed: selected === method.type, disabled: !method.available } : {}"
      :style="lastRoom(index, sortedMethods.length, columns)"
      @click="method.available && emit('select', method.type)"
    >
      <span class="pay-method">
        <img :src="methodIcon(method.type)" alt="" />
        <span data-testid="payment-method-label" class="truncate">{{ methodLabel(method) }}</span>
        <!-- One way with a fee makes the fee part of the choice: every room then says its own, on one line. -->
        <span v-if="sortedMethods.some(item => item.fee_rate > 0)" class="pay-method-fee">{{ t('payment.fee') }} {{ method.fee_rate }}%</span>
      </span>
    </component>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { METHOD_ORDER, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from './providerConfig'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import stripeIcon from '@/assets/icons/stripe.svg'
import airwallexIcon from '@/assets/icons/airwallex.svg'
import paymentIcon from '@/assets/icons/payment.svg'
import PaymentChoice from './PaymentChoice.vue'
import { lastRoom, roomColumns } from './rooms'

export interface PaymentMethodOption {
  type: string
  display_name?: string
  fee_rate: number
  available: boolean
}

const props = defineProps<{
  methods: PaymentMethodOption[]
  selected: string
}>()

const emit = defineEmits<{
  select: [type: string]
}>()

const { t } = useI18n()

const METHOD_ICONS: Record<string, string> = {
  alipay: alipayIcon,
  wxpay: wxpayIcon,
  stripe: stripeIcon,
  airwallex: airwallexIcon,
  credit_card: paymentIcon,
}

const sortedMethods = computed(() => {
  const order: readonly string[] = METHOD_ORDER
  return [...props.methods].sort((a, b) => {
    const ai = order.indexOf(a.type)
    const bi = order.indexOf(b.type)
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
})

const columns = computed(() => roomColumns(sortedMethods.value.length))

function methodIcon(type: string): string {
  if (isBuiltInAlipayMethod(type)) return METHOD_ICONS.alipay
  if (isBuiltInWxpayMethod(type)) return METHOD_ICONS.wxpay
  if (type === 'airwallex') return METHOD_ICONS.airwallex
  return METHOD_ICONS[type] || paymentIcon
}

function methodLabel(method: PaymentMethodOption): string {
  return method.display_name || t(`payment.methods.${method.type}`, method.type)
}
</script>

<style scoped>
.pay-method { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-gap-icon); max-width: 100%; }
.pay-method > img { flex: none; width: var(--ag-icon-control-lg); height: var(--ag-icon-control-lg); object-fit: contain; }
:root body .pay-choice:disabled .pay-method > img:not(#ag) { filter: grayscale(1); opacity: .5; }
:root body .pay-method-fee:not(#ag) { flex: 1 0 100%; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); text-align: center; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .pay-method-only:not(#ag) { display: grid; place-items: center; min-height: var(--ag-band); margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .pay-method-only:has(.pay-method-fee):not(#ag) { min-height: var(--ag-row-list-tall); }
</style>
