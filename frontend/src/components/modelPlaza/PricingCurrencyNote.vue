<template>
  <div class="pricing-currency" aria-live="polite">
    <template v-if="currencyRate">
      <span class="pricing-currency-value">$1 = ¥{{ currencyRate.cnyPerUsd.toFixed(6) }}</span>
      <span class="pricing-currency-date">汇率参考日 {{ currencyRate.rateDate }}</span>
    </template>
    <span v-else>人民币换算暂不可用，正在获取汇率</span>
  </div>
</template>
<script setup lang="ts">
import { currencyRate } from '@/utils/currency'
</script>
<style scoped>
.pricing-currency { display: flex; flex-wrap: wrap; gap: 4px 15px; font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums; }
.pricing-currency-value { font-weight: 600; }
.pricing-currency-date { opacity: .72; }
</style>
