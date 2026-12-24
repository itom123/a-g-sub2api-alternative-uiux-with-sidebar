<template>
  <!-- The page's one word about money: what a price is per, and the rate it was converted at. -->
  <div class="pricing-currency" aria-live="polite">
    <template v-if="currencyRate">
      <span v-if="$slots.default" class="pricing-currency-part"><slot /></span>
      <span class="pricing-currency-part"><span :title="`$1 = ¥${currencyRate.cnyPerUsd.toFixed(6)}`">$1 = ¥{{ currencyRate.cnyPerUsd.toFixed(4) }}</span><time :datetime="currencyRate.rateDate" :title="t('catalog.rateDate', { date: currencyRate.rateDate })">{{ currencyRate.rateDate }}</time></span>
    </template>
    <span v-else>{{ t('catalog.loadingFx') }}</span>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { currencyRate } from '@/utils/currency'
const { t } = useI18n()
</script>
<style scoped>
:root body .pricing-currency:not(#ag) { container: pricing-note / inline-size; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; text-align: center; text-wrap: balance; }
.pricing-currency-part { white-space: nowrap; }
.pricing-currency-part > :deep(* + *)::before, .pricing-currency-part + .pricing-currency-part::before { content: '·'; margin-inline: var(--ag-space-03); }
/* Too narrow for one line: the rate goes under what it is the rate of, and no line begins with a dot. */
@container pricing-note (max-width: 43rem) {
  .pricing-currency-part { flex: 1 1 100%; white-space: normal; text-wrap: balance; }
  .pricing-currency-part + .pricing-currency-part::before { content: none; }
}
</style>
