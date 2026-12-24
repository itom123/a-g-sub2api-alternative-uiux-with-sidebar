<template>
  <!-- How much: the page's one figure, written on a line, and under it the usual sums. A row of sums is a power of ten,
       a column is a 1, a 2 or a 5; a sum fills in the line, so the figure is always the one that counts. -->
  <div class="ag-star pay-amount">
    <label :for="fieldId" class="account-caption">{{ t('payment.amountLabel') }}</label>
    <div class="pay-amount-field" data-span="half">
      <div class="pay-amount-line" :data-invalid="error ? '' : undefined" :style="{ '--ag-digits': digits, '--hint': placeholderText.length }">
        <span aria-hidden="true">{{ symbol }}</span>
        <CurrencyInput v-if="currency === 'USD'" :id="fieldId" :model-value="modelValue" min="0" step="0.01" :aria-invalid="error ? true : undefined" :aria-describedby="error ? `${fieldId}-error` : undefined" @update:model-value="emit('update:modelValue', $event === '' ? null : $event)" />
        <input
          v-else
          :id="fieldId"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          :value="customText"
          :placeholder="placeholderText"
          :aria-invalid="error ? true : undefined"
          :aria-describedby="error ? `${fieldId}-error` : undefined"
          @input="handleInput"
        />
        <span>{{ code }}</span>
      </div>
      <p v-if="error" :id="`${fieldId}-error`" role="alert" class="input-error-text pay-amount-error">{{ error }}</p>
    </div>
  </div>
  <div class="ag-rooms pay-amounts" role="group" :aria-label="t('payment.quickAmounts')" :style="{ '--ag-rooms': columns, '--pay-narrow': narrowColumns }">
    <PaymentChoice
      v-for="(amt, index) in filteredAmounts"
      :key="amt"
      :pressed="modelValue === amt"
      :data-testid="`quick-amount-${amt}`"
      :style="lastRoom(index, filteredAmounts.length, columns)"
      @click="selectAmount(amt)"
    >
      {{ wholeAmount(amt) }}
      <!-- With an offer running, every sum says what it gives (or costs), so all rooms keep one height. -->
      <template v-if="showSecondLine" #note>
        <strong v-if="quoteFor(amt).percent > 0" data-testid="quick-amount-bonus-badge">{{ badgeText(amt) }}</strong>
        <span data-testid="quick-amount-credited">{{ secondLine(amt) }}</span>
      </template>
    </PaymentChoice>
  </div>
</template>

<script setup lang="ts">
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import { formatCny, groupReading, toCny } from '@/utils/currency'
import { ref, computed, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RechargeBonusTier } from '@/types/payment'
import { formatRechargeBonusNumber, quoteRechargeBonus, type RechargeBonusMode } from '@/utils/rechargeBonus'
import PaymentChoice from './PaymentChoice.vue'
import { currencySymbol, formatPaymentAmount, normalizePaymentCurrency } from './currency'
import { lastRoom, roomColumns } from './rooms'

const props = withDefaults(defineProps<{
  amounts?: number[]
  modelValue: number | null
  min?: number
  max?: number
  /** 充值优惠阶梯（按 min_amount 升序）；为空时不显示价签与第二行 */
  bonusTiers?: RechargeBonusTier[]
  /** 阶梯模式：bonus 赠金 / discount 折扣 */
  bonusMode?: RechargeBonusMode
  /** 充值倍率（1 支付币种 = multiplier USD），用于计算到账金额 */
  multiplier?: number
  /** 支付币种（折扣模式第二行实付金额的币种与精度） */
  currency?: string
  /** Why this sum cannot be paid, in one sentence under the field. */
  error?: string
}>(), {
  amounts: () => [10, 20, 50, 100, 200, 500, 1000, 2000, 5000],
  min: 0,
  max: 0,
  bonusTiers: () => [],
  bonusMode: 'bonus',
  multiplier: 1,
  currency: undefined,
  error: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const { t } = useI18n()

const fieldId = useId()
const customText = ref('')
// A USD channel is written in CNY and converted (CurrencyInput); every other currency is written as itself.
const code = computed(() => props.currency === 'USD' ? 'CNY' : normalizePaymentCurrency(props.currency))
const symbol = computed(() => currencySymbol(code.value))
/** The usual sums are whole: "¥1,000", without the ".00" nine times over. */
const wholeAmount = (amt: number) => groupReading(formatPaymentAmount(amt, props.currency)).replace(/\.0+$/, '')

// 0 = no limit
const filteredAmounts = computed(() =>
  props.amounts.filter((a) => (props.min <= 0 || a >= props.min) && (props.max <= 0 || a <= props.max))
)

/** Seven sums (up to 1,000, a usual limit) keep the threes of nine: two powers of ten and the last one alone in its row. */
const columnsOf = (max?: number) => filteredAmounts.value.length === 7 ? 3 : roomColumns(filteredAmounts.value.length, max)
const columns = computed(() => columnsOf())
const narrowColumns = computed(() => columnsOf(3))

const showSecondLine = computed(() => props.bonusTiers.length > 0)

function currencyDigits(): number {
  if (!props.currency) return 2
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: props.currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

function quoteFor(amt: number) {
  return quoteRechargeBonus(props.bonusTiers, amt, {
    multiplier: props.multiplier,
    mode: props.bonusMode,
    currencyDigits: currencyDigits(),
  })
}

// 价签文案：赠金「+20%」，折扣「20% OFF」
function badgeText(amt: number): string {
  const percent = formatRechargeBonusNumber(quoteFor(amt).percent)
  return props.bonusMode === 'discount' ? `${percent}% OFF` : `+${percent}%`
}

function secondLine(amt: number): string {
  const quote = quoteFor(amt)
  if (props.bonusMode === 'discount') {
    return t('payment.rechargeBonus.payShort', { amount: groupReading(formatPaymentAmount(quote.payBase, props.currency)) })
  }
  return t('payment.rechargeBonus.creditedShort', { amount: groupReading(formatCny(quote.credited)) })
}

/** The limits, grouped as the sums below them are. */
const placeholderText = computed(() => {
  const [min, max] = [props.min, props.max].map(limit => groupReading(String(limit)))
  if (props.min > 0 && props.max > 0) return `${min} – ${max}`
  if (props.min > 0) return `≥ ${min}`
  if (props.max > 0) return `≤ ${max}`
  return t('payment.enterAmount')
})

/** How long the sum in the line is: a long one is written smaller, so no digit is ever cut. */
const digits = computed(() => Math.max(1, props.currency === 'USD' ? String(Number(toCny(props.modelValue).toPrecision(12))).length : customText.value.length))

const AMOUNT_PATTERN = /^\d*(\.\d{0,2})?$/

function selectAmount(amt: number) {
  customText.value = String(amt)
  emit('update:modelValue', amt)
}

function handleInput(e: Event) {
  const input = e.target as HTMLInputElement
  const val = input.value
  if (!AMOUNT_PATTERN.test(val)) {
    input.value = customText.value
    return
  }
  customText.value = val
  if (val === '') {
    emit('update:modelValue', null)
    return
  }
  const num = parseFloat(val)
  if (!isNaN(num) && num > 0) {
    emit('update:modelValue', num)
  } else {
    emit('update:modelValue', null)
  }
}

watch(() => props.modelValue, (v) => {
  if (v !== null && String(v) !== customText.value) {
    customText.value = String(v)
  }
}, { immediate: true })
</script>

<style scoped>
:root body .pay-amount:not(#ag) { align-content: center; }
/* The message stands 4px under the field, in the star's own air: its first line takes no height, so nothing moves. */
.pay-amount-field { --message: var(--ag-lead-caption); }
:root body .pay-amount-error:not(#ag) { margin: var(--ag-gap-help) 0 calc((var(--ag-gap-help) + var(--message)) * -1); text-wrap: balance; }
/* A cheque's line: the sign at its start, the currency at its end, the sum on the axis between them. */
.pay-amount-line { --room: calc((100cqi - 2 * var(--ag-space-09)) * 1.6); --size: var(--ag-type-display); display: grid; grid-template-columns: var(--ag-space-09) minmax(0, 1fr) var(--ag-space-09); align-items: baseline; border-bottom: 1px solid var(--ag-rule); container-type: inline-size; }
/* Written on, the line is twice as strong, as a field's frame is; a refused sum makes it red either way. */
:root body .pay-amount-line:focus-within:not(#ag) { box-shadow: inset 0 calc(var(--ag-line) * -1) 0 var(--ag-ink) !important; }
:root body .pay-amount-line[data-invalid]:not(#ag) { border-color: var(--ag-crit) !important; }
:root body .pay-amount-line[data-invalid]:focus-within:not(#ag) { box-shadow: inset 0 calc(var(--ag-line) * -1) 0 var(--ag-crit) !important; }
.pay-amount-line > :first-child { text-align: left; }
.pay-amount-line > :last-child { text-align: right; }
:root body .pay-amount-line > span:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .pay-amount-line > input:not(#ag) { width: 100%; height: calc(var(--ag-space-05) * 4.5); padding: 0; border: 0 !important; outline: 0 !important; background: transparent !important; font-size: clamp(var(--ag-type-body), var(--room) / var(--ag-digits), var(--size)); font-weight: 600; line-height: var(--ag-lead-display); text-align: center; font-variant-numeric: tabular-nums; appearance: textfield; }
:root body .pay-amount-line > input:not(#ag)::placeholder { font-size: clamp(var(--ag-type-body), var(--room) / var(--hint), var(--ag-type-heading)); font-weight: 400; opacity: 1; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
.pay-amount-line > input::-webkit-inner-spin-button { appearance: none; margin: 0; }
/* Equal rooms, also where a phone gives the offer of the larger sums a line of its own. */
.pay-amounts { grid-auto-rows: 1fr; }
:root body .pay-amount-line > input[aria-invalid='true']:not(#ag):not(#ag) { outline: 0 !important; }
@media (max-width: 767px) {
  .pay-amounts { grid-template-columns: repeat(var(--pay-narrow), minmax(0, 1fr)); }
  .pay-amount-field { --message: var(--ag-lead-body); }
  .pay-amount-line { --size: var(--ag-type-hero); }
}
</style>
