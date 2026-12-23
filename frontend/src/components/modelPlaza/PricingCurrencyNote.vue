<template>
  <div class="pricing-currency" aria-live="polite">
    <template v-if="currencyRate">
      <span class="pricing-currency-value">$1 = ¥{{ currencyRate.cnyPerUsd.toFixed(6) }}</span>
      <span class="pricing-currency-date">{{ t('catalog.rateDate', { date: currencyRate.rateDate }) }}</span>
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
.pricing-currency { display: flex; flex-wrap: wrap; gap: 4px 15px; font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums; }
.pricing-currency-value { font-weight: 600; }
.pricing-currency-date { opacity: .72; }
</style>
