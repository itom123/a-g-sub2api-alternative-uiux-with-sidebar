<template>
  <!-- What is happening now, over a window the reader picks: four figures, then which models answered. -->
  <section class="ag-rooms" style="--ag-rooms: 1" data-testid="account-active-now" :aria-label="t('accountInsights.active.title')">
    <TitleCard
      :title="t('accountInsights.active.title')"
      :right="{ value: selectedWindow, label: t('accountInsights.active.window'), testid: 'account-active-window', options: windows.map((window) => ({ value: window.id, label: label(window.id) })) }"
      @update:right="emit('update:selectedWindow', $event as ActiveNowWindow['id'])"
    />
    <p v-if="unavailable" role="status" class="account-panel-close account-caption">{{ t('accountInsights.common.dataUnavailable') }}</p>
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <template v-else-if="current">
      <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4">
        <div v-for="figure in figures" :key="figure.key" :data-metric="figure.key"><dt>{{ figure.label }}</dt><dd :title="figure.exact && `${figure.label}: ${figure.exact}`">{{ figure.value }}</dd></div>
      </dl>
      <ul v-if="current.modelShares.length" class="ag-rooms account-bars" data-stack style="--ag-rooms: 2" :aria-label="t('accountInsights.active.modelShare')">
        <li v-for="model in current.modelShares" :key="model.model">
          <span class="account-bar-name" :title="model.model">{{ model.model }}</span><span class="account-bar-value">{{ Math.round(model.share * 100) }}%</span>
          <span class="ag-usage-meter" aria-hidden="true"><span :style="{ width: `${model.share * 100}%` }" /></span>
        </li>
      </ul>
      <p v-else class="account-panel-close account-caption">{{ t('accountInsights.active.noData') }}</p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import type { ActiveNowWindow } from './types'
import { formatUsageCount, formatUsageInteger } from '@/utils/usageDisplay'
const props = defineProps<{ windows: ActiveNowWindow[]; selectedWindow: ActiveNowWindow['id']; loading: boolean; unavailable?: boolean }>()
const emit = defineEmits<{ 'update:selectedWindow': [value: ActiveNowWindow['id']] }>()
const { t } = useI18n()
const current = computed(() => props.windows.find((window) => window.id === props.selectedWindow) || props.windows[0])
const figures = computed(() => {
  const now = current.value
  if (!now) return []
  return [
    { key: 'rpm', label: t('accountInsights.active.rpm'), value: format(now.rpm), exact: exact(now.rpm) },
    { key: 'tpm', label: t('accountInsights.active.tpm'), value: format(now.tpm), exact: exact(now.tpm) },
    { key: 'calls', label: t('accountInsights.keys.calls'), value: format(now.requests), exact: exact(now.requests) },
    { key: 'lastCall', label: t('accountInsights.active.lastCall'), value: now.lastCallAt ? relative(now.lastCallAt) : '—', exact: undefined },
  ]
})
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
const relative = (value: string) => { const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000)); return minutes < 60 ? t('accountInsights.runway.short.minutes', { count: minutes }) : t('accountInsights.runway.short.hours', { count: Math.floor(minutes / 60) }) }
</script>
