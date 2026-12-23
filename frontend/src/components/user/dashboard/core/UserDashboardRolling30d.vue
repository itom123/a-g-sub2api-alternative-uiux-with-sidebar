<template>
  <section class="card account-card" data-testid="rolling-30d"><header class="account-section-head"><h3 class="account-section-title">{{ t('accountInsights.rolling.title') }}</h3><span class="account-section-meta">{{ t('accountInsights.rolling.subtitle') }}</span></header><div class="account-metric-strip" style="--account-strip-columns: 6"><AccountMetric :label="t('accountInsights.rolling.spend')" :value="money(summary.actualCostUsd)" /><AccountMetric :label="t('accountInsights.rolling.requests')" :value="formatUsageCount(summary.requests)" :exact="formatUsageInteger(summary.requests)" /><AccountMetric :label="t('accountInsights.rolling.tokens')" :value="formatUsageCount(summary.totalTokens)" :exact="formatUsageInteger(summary.totalTokens)" /><AccountMetric :label="t('accountInsights.rolling.activeDays')" :value="formatUsageInteger(summary.activeDays)" /><AccountMetric :label="t('accountInsights.consistency.callsPerActiveDay')" :value="formatUsageCount(callsPerActiveDay)" :exact="formatUsageInteger(callsPerActiveDay)" /><AccountMetric :label="t('accountInsights.rolling.tokensPerCall')" :value="formatUsageCount(summary.tokensPerCall)" :exact="formatUsageInteger(summary.tokensPerCall)" /></div></section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCny } from '@/utils/currency'
import { formatUsageCount, formatUsageInteger } from '@/utils/usageDisplay'
import AccountMetric from '../AccountMetric.vue'
import type { DashboardRolling30d } from '../insights/types'
const props = defineProps<{ summary: DashboardRolling30d; loading: boolean }>()
const callsPerActiveDay = computed(() => props.summary.requests == null || props.summary.activeDays == null ? null : props.summary.activeDays > 0 ? Math.round(props.summary.requests / props.summary.activeDays) : 0)
const { t } = useI18n()
function money(v: number | null): string { if (v == null || !Number.isFinite(Number(v))) return '—'; const value = formatCny(v, 2); return value === '-' ? '—' : value }
</script>
