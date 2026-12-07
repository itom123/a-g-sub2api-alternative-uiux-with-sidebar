<template>
  <!-- One summary panel (owner, 7 December 2026: four equal boxes centred unequal content, the token split wrapped
       with dangling slashes and three cost figures crowded one cell). The four headline figures share one aligned grid,
       top-aligned; the token split and the cost bases follow as two labelled lists with their figures in one column.
       The headline cost is short for scanning; the cost list keeps the exact four-place figures. -->
  <section class="card ag-usage-summary" data-testid="usage-summary" :aria-label="t('usage.inSelectedRange')">
    <dl class="ag-usage-figures">
      <div class="ag-usage-figure" data-figure="cost">
        <dt>{{ t('usage.totalCost') }}</dt>
        <dd class="ag-usage-figure-value" :title="`¥${cnyNumber(stats?.total_actual_cost || 0, 4)}`">¥{{ cnyNumber(stats?.total_actual_cost || 0, 2) }}</dd>
      </div>
      <div class="ag-usage-figure" data-figure="requests">
        <dt>{{ t('usage.totalRequests') }}</dt>
        <dd class="ag-usage-figure-value">{{ stats?.total_requests?.toLocaleString() || '0' }}</dd>
      </div>
      <div class="ag-usage-figure" data-figure="tokens">
        <dt>{{ t('usage.totalTokens') }}</dt>
        <dd class="ag-usage-figure-value">{{ formatTokens(stats?.total_tokens || 0) }}</dd>
      </div>
      <div class="ag-usage-figure" data-figure="duration">
        <dt>{{ t('usage.avgDuration') }}</dt>
        <dd class="ag-usage-figure-value">{{ formatDuration(stats?.average_duration_ms || 0) }}</dd>
      </div>
    </dl>
    <div class="ag-usage-breakdowns">
      <dl class="ag-usage-breakdown" data-testid="usage-token-breakdown">
        <div>
          <dt>{{ t('usage.in') }}</dt>
          <dd>{{ formatTokens(stats?.total_input_tokens || 0) }}</dd>
        </div>
        <div>
          <dt>{{ t('usage.out') }}</dt>
          <dd>{{ formatTokens(stats?.total_output_tokens || 0) }}</dd>
        </div>
        <div>
          <dt>
            <HelpTooltip width-class="w-56" :spaced="false">
              <template #trigger>
                <span class="inline-flex cursor-help items-center gap-0.5">
                  <span>{{ cacheLabel() }}</span>
                  <Icon name="infoCircle" size="compact" class="text-gray-400" aria-hidden="true" />
                </span>
              </template>
              <span class="mb-2 block font-medium">{{ cacheDetailLabel() }}</span>
              <span class="flex items-center justify-between gap-3 text-gray-300">
                <span>{{ t('usage.cacheCreationTokensLabel') }}</span>
                <span class="tabular-nums">{{ formatTokens(stats?.total_cache_creation_tokens || 0) }}</span>
              </span>
              <span class="mt-1 flex items-center justify-between gap-3 text-gray-300">
                <span>{{ t('usage.cacheReadTokensLabel') }}</span>
                <span class="tabular-nums">{{ formatTokens(stats?.total_cache_read_tokens || 0) }}</span>
              </span>
            </HelpTooltip>
          </dt>
          <dd>{{ formatTokens(stats?.total_cache_tokens || 0) }}</dd>
        </div>
      </dl>
      <dl class="ag-usage-breakdown" data-testid="usage-cost-breakdown">
        <div>
          <dt>{{ t('usage.totalCost') }}</dt>
          <dd>¥{{ cnyNumber(stats?.total_actual_cost || 0, 4) }}</dd>
        </div>
        <div v-if="showAccountCost && totalAccountCost != null">
          <dt>{{ t('usage.accountCost') }}</dt>
          <dd>¥{{ cnyNumber(totalAccountCost, 4) }}</dd>
        </div>
        <div>
          <dt>{{ t('usage.standardCost') }}</dt>
          <dd><span :class="{ 'line-through': strikeStandardCost }">¥{{ cnyNumber(stats?.total_cost || 0, 4) }}</span></dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { cnyNumber } from '@/utils/currency'
import { formatUsageDuration, formatUsageTokens } from '@/utils/usageDisplay'

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminUsageStatsResponse } from '@/api/admin/usage'
import type { UsageStatsResponse } from '@/types'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

const props = withDefaults(defineProps<{
  stats: (AdminUsageStatsResponse | UsageStatsResponse) | null
  showAccountCost?: boolean
  strikeStandardCost?: boolean
}>(), {
  showAccountCost: true,
  strikeStandardCost: false,
})

const { t } = useI18n()

const totalAccountCost = computed(() => {
  const stats = props.stats as (AdminUsageStatsResponse & { total_account_cost?: number }) | null
  return stats?.total_account_cost ?? null
})
const showAccountCost = computed(() => props.showAccountCost)
const strikeStandardCost = computed(() => props.strikeStandardCost)

const formatDuration = formatUsageDuration
const formatTokens = formatUsageTokens

const cacheLabel = () => t('usage.cacheTotal')
const cacheDetailLabel = () => t('usage.cacheBreakdown')
</script>
