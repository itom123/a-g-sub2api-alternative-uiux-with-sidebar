<template>
  <section class="card account-card" data-testid="rolling-30d"><header class="account-section-head"><h3 class="account-section-title">{{ t('accountInsights.rolling.title') }}</h3><span class="account-section-meta">{{ t('accountInsights.rolling.subtitle') }}</span></header><div class="account-metric-strip" style="--account-strip-columns: 6"><Stat :label="t('accountInsights.rolling.spend')" :value="money(summary.actualCostUsd)" /><Stat :label="t('accountInsights.rolling.requests')" :value="format(summary.requests)" /><Stat :label="t('accountInsights.rolling.tokens')" :value="format(summary.totalTokens)" /><Stat :label="t('accountInsights.rolling.activeDays')" :value="format(summary.activeDays)" /><Stat :label="t('accountInsights.consistency.callsPerActiveDay')" :value="callsPerActiveDay" /><Stat :label="t('accountInsights.rolling.tokensPerCall')" :value="format(summary.tokensPerCall)" /></div></section>
</template>
<script setup lang="ts">
import { computed, defineComponent, h } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCny } from '@/utils/currency'
import type { DashboardRolling30d } from '../insights/types'
const props = defineProps<{ summary: DashboardRolling30d; loading: boolean }>()
const callsPerActiveDay = computed(() => props.summary.requests == null || props.summary.activeDays == null ? '—' : props.summary.activeDays > 0 ? Math.round(props.summary.requests / props.summary.activeDays).toLocaleString() : '0')
const { t } = useI18n()
function format(v: number | null): string { return v == null || !Number.isFinite(v) ? '—' : Math.round(Number(v)).toLocaleString() }
function money(v: number | null): string { if (v == null || !Number.isFinite(Number(v))) return '—'; const value = formatCny(v, 2); return value === '-' ? '—' : value }
const Stat = defineComponent({ props: { label: String, value: String }, setup(p) { return () => h('div', { class: 'account-metric account-metric-plain' }, [h('p', { class: 'account-metric-label' }, p.label), h('p', { class: 'account-metric-value' }, p.value)]) } })
</script>
