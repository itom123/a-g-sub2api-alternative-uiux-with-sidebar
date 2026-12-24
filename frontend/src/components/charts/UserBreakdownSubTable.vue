<template>
  <!-- Who made a row's figures: rows of the parent table, so every value stands under its own heading. -->
  <tr v-if="loading" class="ag-breakdown-row"><td :colspan="columnCount" class="ag-breakdown-state"><LoadingSpinner /></td></tr>
  <tr v-else-if="items.length === 0" class="ag-breakdown-row"><td :colspan="columnCount" class="ag-breakdown-state">{{ t('admin.dashboard.noDataAvailable') }}</td></tr>
  <template v-else>
    <tr v-for="user in items" :key="user.user_id" class="ag-breakdown-row">
      <td :colspan="labelColspan > 1 ? labelColspan : undefined" class="ag-breakdown-name" :title="user.email"><span>{{ user.email || t('admin.redeem.userPrefix', { id: user.user_id }) }}</span></td>
      <td :data-label="t('admin.dashboard.requests')">{{ user.requests.toLocaleString() }}</td>
      <td :data-label="t('admin.dashboard.tokens')">{{ formatTokens(user.total_tokens) }}</td>
      <td :data-label="t('admin.dashboard.actual')">¥{{ cnyCost(user.actual_cost) }}</td>
      <td v-if="showAccountCost" :data-label="t('admin.dashboard.accountCost')">¥{{ cnyCost(user.account_cost) }}</td>
      <td :data-label="t('admin.dashboard.standard')">¥{{ cnyCost(user.cost) }}</td>
    </tr>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { UserBreakdownItem } from '@/types'
import { cnyCost } from '@/utils/currency'

const props = withDefaults(defineProps<{
  items: UserBreakdownItem[]
  loading?: boolean
  showAccountCost?: boolean
  labelColspan?: number
}>(), {
  loading: false,
  showAccountCost: true,
  labelColspan: 1,
})

const { t } = useI18n()
const columnCount = computed(() => props.labelColspan + (props.showAccountCost ? 5 : 4))

const formatTokens = (value: number): string => {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`
  return value.toLocaleString()
}
</script>

<style scoped>
/* The name is one step in from the row it belongs to; the figures keep to their headings. */
:root body tr.ag-breakdown-row > .ag-breakdown-name:not(#ag):not(#ag):not(#ag) { padding-inline-start: var(--ag-space-08); }
.ag-breakdown-name > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@container share-list (max-width: 55.99rem) {
  :root body tr.ag-breakdown-row > :is(.ag-breakdown-name, .ag-breakdown-state):not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1; padding-inline: var(--ag-space-05) 0; }
  :root body tr.ag-breakdown-row > .ag-breakdown-state:not(#ag):not(#ag):not(#ag) { padding-inline: 0; text-align: center; }
  :root body tr.ag-breakdown-row > td:nth-child(2):not(#ag):not(#ag):not(#ag) { text-align: left; }
  :root body tr.ag-breakdown-row > td:nth-child(3):not(#ag):not(#ag):not(#ag) { text-align: center; }
}
</style>
