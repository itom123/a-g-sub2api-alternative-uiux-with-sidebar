<template>
  <div ref="container" class="ag-currency" @mouseenter="panel.enter" @mouseleave="panel.leave">
    <!-- The rate as a hover panel hanging from the header (owner, 6 December 2026: "汇率也应该变成hover栏目显示"); a
         press pins it, for touch screens and keyboards. -->
    <button
      type="button"
      class="btn-ghost btn-icon ag-header-control inline-flex items-center justify-center"
      :title="t('common.currency.title')"
      :aria-label="t('common.currency.title')"
      :aria-expanded="panel.open.value"
      aria-controls="header-currency-panel"
      data-testid="currency-trigger"
      @click="panel.toggle"
    >
      <Icon name="creditCard" size="sm" />
    </button>
    <div
      v-if="panel.open.value"
      id="header-currency-panel"
      class="ag-hang-panel"
      :style="[panel.style.value, { '--ag-hang-width': '19rem' }]"
      role="dialog"
      :aria-label="t('common.currency.title')"
      data-testid="currency-panel"
    >
      <p class="ag-hang-head"><span><span class="ag-hang-prompt" aria-hidden="true">&gt;</span>{{ t('common.currency.title') }}</span></p>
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { currencyRate } from '@/utils/currency'
import { buildApiUrl } from '@/api/url'
import Icon from '@/components/icons/Icon.vue'
import { useHeaderPanel } from '@/composables/useHeaderPanel'

const { t } = useI18n()
const container = ref<HTMLElement | null>(null)
const panel = useHeaderPanel(container)
const shanghaiTime = (value: string) => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
</script>
