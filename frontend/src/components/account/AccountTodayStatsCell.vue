<template>
  <!-- Two lines: what came and what failed; what it used and what it cost. The hint names all five. -->
  <span v-if="props.loading && !props.stats" class="inline-block h-3 w-24 animate-pulse rounded bg-gray-200 dark:bg-gray-700" role="status" :aria-label="t('common.loading')"></span>
  <span v-else-if="props.error && !props.stats" class="badge badge-warning">{{ props.error }}</span>
  <HelpTooltip v-else-if="props.stats" :spaced="false" width-class="w-max" class="ag-account-today">
    <template #trigger>
      <span class="ag-account-today-lines">
        <span>
          {{ formatNumber(props.stats.requests) }} {{ t('admin.accounts.requestUnit') }}<span v-if="props.stats.upstream_errors != null" data-testid="today-upstream-errors"> · <span :class="{ 'text-red-600 font-semibold': props.stats.upstream_errors > 0 }">{{ t('admin.accounts.stats.errorCount', { count: formatNumber(props.stats.upstream_errors) }) }}</span></span>
        </span>
        <span>{{ formatTokens(props.stats.tokens) }} · {{ formatCurrency(props.stats.cost) }}</span>
      </span>
    </template>
    <dl class="ag-account-today-facts">
      <template v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></template>
    </dl>
  </HelpTooltip>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import type { WindowStats } from '@/types'
import { formatNumber, formatCurrency } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    stats?: WindowStats | null
    loading?: boolean
    error?: string | null
  }>(),
  {
    stats: null,
    loading: false,
    error: null
  }
)

const { t } = useI18n()

// Format large token numbers (e.g., 1234567 -> 1.23M)
const formatTokens = (tokens: number): string => {
  if (tokens >= 1000000) {
    return `${(tokens / 1000000).toFixed(2)}M`
  } else if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}K`
  }
  return tokens.toString()
}

const facts = computed(() => {
  const stats = props.stats
  if (!stats) return []
  return [
    { label: t('admin.accounts.stats.requests'), value: formatNumber(stats.requests) },
    { label: t('admin.accounts.stats.tokens'), value: formatTokens(stats.tokens) },
    { label: t('usage.accountBilled'), value: formatCurrency(stats.cost) },
    ...(stats.user_cost != null ? [{ label: t('usage.userBilled'), value: formatCurrency(stats.user_cost) }] : []),
    ...(stats.upstream_errors != null ? [{ label: t('admin.accounts.stats.upstreamErrors'), value: formatNumber(stats.upstream_errors) }] : []),
  ]
})
</script>

<style scoped>
.ag-account-today-lines { display: grid; justify-items: center; cursor: help; white-space: nowrap; font-variant-numeric: tabular-nums; }
.data-card .ag-account-today-lines { justify-items: end; white-space: normal; }
.ag-account-today-facts { display: grid; grid-template-columns: auto auto; gap: 4px 24px; margin: 0; }
.ag-account-today-facts :is(dt, dd) { margin: 0; }
.ag-account-today-facts dd { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
</style>
