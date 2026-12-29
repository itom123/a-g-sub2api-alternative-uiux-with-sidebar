<template>
  <!-- One figure a room and nothing under it (owner, 7 December: "four equal boxes centred unequal content … three cost
       figures crowded one cell"). A customer reads two rows of four, an admin three of three: the costs, the totals, what
       the tokens were. Spend and tokens open their exact parts, on hover, focus and touch alike. Unknown is a dash. -->
  <dl class="ag-rooms ag-figures" data-pair :style="{ '--ag-rooms': withAccountCost ? 3 : 4 }" data-testid="usage-summary" :aria-label="t('usage.inSelectedRange')">
    <div v-for="figure in figures" :key="figure.key" :data-figure="figure.key">
      <dt>{{ figure.label }}</dt>
      <dd><ExactFigure :lines="figure.exact"><GlitchValue :value="figure.value" /></ExactFigure></dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import GlitchValue from '@/components/common/GlitchValue.vue'
import ExactFigure from './ExactFigure.vue'
import type { AdminUsageStatsResponse } from '@/api/admin/usage'
import type { UsageStatsResponse } from '@/types'
import { formatCny } from '@/utils/currency'
import { formatUsageDuration, formatUsageTokens } from '@/utils/usageDisplay'

const props = withDefaults(defineProps<{
  stats: (AdminUsageStatsResponse | UsageStatsResponse) | null
  showAccountCost?: boolean
  /** What the money of these figures does not count, in words; nothing when it counts all. */
  leftOut?: string
}>(), {
  showAccountCost: true,
  leftOut: '',
})

const { t } = useI18n()

const money = (usd: number | null | undefined, digits = 2): string => {
  const text = formatCny(usd || 0, digits)
  return text === '-' ? '—' : text
}
const count = (value: number | null | undefined): string => (value || 0).toLocaleString()

const totalAccountCost = computed(() => (props.stats as Partial<AdminUsageStatsResponse> | null)?.total_account_cost ?? null)
/** The cost has its room while the figures load, and goes only when the server does not know it. */
const withAccountCost = computed(() => props.showAccountCost && (!props.stats || totalAccountCost.value != null))

const ADMIN_ORDER = ['cost', 'account', 'standard', 'requests', 'tokens', 'duration', 'input', 'output', 'cache'] as const
const CUSTOMER_ORDER = ['cost', 'requests', 'tokens', 'duration', 'standard', 'input', 'output', 'cache'] as const
const figures = computed(() => {
  const stats = props.stats
  const show = (value: () => string) => (stats ? value() : '—')
  const rooms: Record<(typeof ADMIN_ORDER)[number], { label: string; value: string; exact?: Array<{ label: string; value: string }> }> = {
    cost: {
      label: t('usage.totalCost'),
      value: show(() => money(stats!.total_actual_cost)),
      exact: stats ? [
        { label: t('usage.actualCost'), value: money(stats.total_actual_cost, 4) },
        ...(withAccountCost.value ? [{ label: t('usage.accountCost'), value: money(totalAccountCost.value, 4) }] : []),
        { label: t('usage.standardCost'), value: money(stats.total_cost, 4) },
        ...(props.leftOut ? [{ label: t('admin.dashboard.leftOut'), value: props.leftOut }] : []),
      ] : undefined,
    },
    account: { label: t('usage.accountCost'), value: show(() => money(totalAccountCost.value)) },
    standard: { label: t('usage.standardCost'), value: show(() => money(stats!.total_cost)) },
    requests: { label: t('usage.totalRequests'), value: show(() => count(stats!.total_requests)) },
    tokens: {
      label: t('usage.totalTokens'),
      value: show(() => formatUsageTokens(stats!.total_tokens || 0)),
      exact: stats ? [
        { label: t('usage.in'), value: count(stats.total_input_tokens) },
        { label: t('usage.out'), value: count(stats.total_output_tokens) },
        { label: t('usage.cacheCreationTokensLabel'), value: count(stats.total_cache_creation_tokens) },
        { label: t('usage.cacheReadTokensLabel'), value: count(stats.total_cache_read_tokens) },
      ] : undefined,
    },
    // Nothing asked, nothing timed: there is no average to give.
    duration: { label: t('usage.avgDuration'), value: show(() => (stats!.total_requests || stats!.average_duration_ms ? formatUsageDuration(stats!.average_duration_ms || 0) : '—')) },
    input: { label: t('usage.in'), value: show(() => formatUsageTokens(stats!.total_input_tokens || 0)) },
    output: { label: t('usage.out'), value: show(() => formatUsageTokens(stats!.total_output_tokens || 0)) },
    cache: { label: t('usage.cacheTotal'), value: show(() => formatUsageTokens(stats!.total_cache_tokens || 0)) },
  }
  return (withAccountCost.value ? ADMIN_ORDER : CUSTOMER_ORDER).map((key) => ({ key, ...rooms[key] }))
})
</script>
