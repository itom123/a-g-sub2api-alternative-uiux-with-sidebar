<template>
  <dl v-if="currencyRate" class="ag-hang-rows">
    <div><dt>{{ t('common.currency.rate') }}</dt><dd data-strong="true">1 USD = ¥{{ currencyRate.cnyPerUsd.toFixed(6) }}</dd></div>
    <div><dt>{{ t('common.currency.source') }}</dt><dd>ECB · {{ currencyRate.rateDate }}</dd></div>
    <div><dt>{{ t('common.currency.updated') }}</dt><dd>{{ shanghaiTime(currencyRate.updatedAt) }}</dd></div>
    <div><dt>{{ t('common.currency.schedule') }}</dt><dd>{{ t('common.currency.weekly') }}</dd></div>
  </dl>
  <p v-if="currencyRate && Date.now() > Date.parse(currencyRate.nextRefreshAt)" class="ag-hang-note" role="status">[!] {{ t('common.currency.stale') }}</p>
  <p v-if="!currencyRate" class="ag-hang-note" role="status">[!] {{ t('common.currency.unavailable') }}</p>
  <a :href="buildApiUrl('/currency')" target="_blank" rel="noopener noreferrer" class="ag-hang-foot">
    <Icon name="externalLink" size="sm" />{{ t('common.currency.api') }}
  </a>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { currencyRate } from '@/utils/currency'
import { buildApiUrl } from '@/api/url'
import Icon from '@/components/icons/Icon.vue'

const { t, locale } = useI18n()
const shanghaiTime = (value: string) => new Date(value).toLocaleString(locale.value === 'zh' ? 'zh-CN' : 'en-GB', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short', hour12: false })
</script>
