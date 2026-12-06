<template>
  <section class="card account-card min-w-0" data-testid="account-active-now">
    <header class="account-section-head"><div><h3 class="account-section-title">{{ t('accountInsights.active.title') }}</h3><p class="account-section-meta">{{ t('accountInsights.active.subtitle') }}</p></div><div class="ag-segmented ag-segmented-sm" role="tablist" :aria-label="t('accountInsights.active.window')"><button v-for="window in windows" :key="window.id" type="button" role="tab" :aria-selected="selectedWindow === window.id" @click="emit('update:selectedWindow', window.id)">{{ label(window.id) }}</button></div></header>
    <LoadingSpinner v-if="loading" class="mx-auto" />
    <p v-if="unavailable" role="status" class="mb-3 text-xs">{{ t('accountInsights.common.dataUnavailable') }}</p>
    <template v-if="!loading && current">
      <div class="account-metric-strip account-active-metrics"><Metric :label="t('accountInsights.active.rpm')" :value="format(current.rpm)" :exact="exact(current.rpm)" /><Metric :label="t('accountInsights.active.tpm')" :value="format(current.tpm)" :exact="exact(current.tpm)" /><Metric :label="t('accountInsights.keys.calls')" :value="format(current.requests)" :exact="exact(current.requests)" /><Metric :label="t('accountInsights.active.lastCall')" :value="current.lastCallAt ? relative(current.lastCallAt) : t('accountInsights.active.noCall')" /></div>
      <div class="account-share"><p class="account-control-label">{{ t('accountInsights.active.modelShare') }}</p><div v-if="current.modelShares.length" class="account-share-rows"><div v-for="model in current.modelShares" :key="model.model" class="account-share-row"><span class="account-share-name" :title="model.model">{{ model.model }}</span><div class="ag-usage-meter" style="margin: 0"><span :style="{ width: `${model.share * 100}%` }" /></div><span class="account-share-value">{{ Math.round(model.share * 100) }}%</span></div></div><p v-else class="account-section-meta">{{ t('accountInsights.active.noData') }}</p></div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, h } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { ActiveNowWindow } from './types'
import { formatUsageCount, formatUsageInteger } from '@/utils/usageDisplay'
import GlitchValue from '@/components/common/GlitchValue.vue'
const props = defineProps<{ windows: ActiveNowWindow[]; selectedWindow: ActiveNowWindow['id']; loading: boolean; unavailable?: boolean }>()
const emit = defineEmits<{ 'update:selectedWindow': [value: ActiveNowWindow['id']] }>()
const { t } = useI18n()
const windows = computed(() => props.windows)
const current = computed(() => props.windows.find((window) => window.id === props.selectedWindow) || props.windows[0])
const label = (id: ActiveNowWindow['id']) => id === '60m' ? t('accountInsights.active.sixtyMinutes') : id === '12h' ? t('accountInsights.active.twelveHours') : t('accountInsights.active.twentyFourHours')
const format = (value: number | null) => {
  if (value === null || !Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  const magnitude = Math.abs(value)
  if (magnitude < 0.01) return '<0.01'
  if (magnitude < 1) return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return formatUsageCount(value)
}
const exact = (value: number | null) => value === null || !Number.isFinite(value) || Math.abs(value) < 1e4 ? undefined : formatUsageInteger(value)
const relative = (value: string) => { const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000)); return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h` }
const Metric = (props: { label: string; value: string; exact?: string }) => { const exact = props.exact ? `${props.label}: ${props.exact}` : undefined; return h('dl', { class: 'account-metric account-metric-plain' }, [h('dt', { class: 'account-metric-label' }, props.label), h('dd', { class: 'account-metric-value', title: exact, 'aria-label': exact }, [h(GlitchValue, { value: props.value })])]) }
</script>
