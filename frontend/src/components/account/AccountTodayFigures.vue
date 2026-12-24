<template>
  <SetSection :title="t('admin.accounts.columns.todayStats')" bare>
    <!-- An account's traffic today, as four equal figures under one name. -->
    <dl class="ag-figures ag-rooms" data-pair data-word :style="{ '--ag-rooms': stats.user_cost == null ? 3 : 4 }" data-testid="account-today-figures">
      <div data-testid="today-requests"><dt>{{ t('admin.accounts.stats.requests') }}</dt><dd>{{ formatCompactNumber(stats.requests, { allowBillions: false }) }}</dd></div>
      <div data-testid="today-tokens"><dt>{{ t('admin.accounts.stats.tokens') }}</dt><dd>{{ formatCompactNumber(stats.tokens) }}</dd></div>
      <div data-testid="today-account-cost"><dt>{{ t('usage.accountBilled') }}</dt><dd>¥{{ cnyNumber(stats.cost) }}</dd></div>
      <div v-if="stats.user_cost != null" data-testid="today-user-cost"><dt>{{ t('usage.userBilled') }}</dt><dd>¥{{ cnyNumber(stats.user_cost) }}</dd></div>
    </dl>
  </SetSection>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SetSection from '@/components/common/SetSection.vue'
import type { WindowStats } from '@/types'
import { cnyNumber } from '@/utils/currency'
import { formatCompactNumber } from '@/utils/format'

defineProps<{ stats: WindowStats }>()
const { t } = useI18n()
</script>
