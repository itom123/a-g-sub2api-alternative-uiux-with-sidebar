<template>
  <!-- The page's title card: over which days, how it stands as a whole, how often it is read again. -->
  <header class="ag-title-card monitor-hero">
    <div class="ag-title-side">
      <Icon name="calendar" size="sm" class="ag-fill-mark" aria-hidden="true" />
      <Select
        class="ag-fill"
        :model-value="window"
        :options="windowOptions"
        :searchable="false"
        :aria-label="t('admin.dashboard.timeRange')"
        :data-value="window"
        data-testid="monitor-window"
        @update:model-value="emit('update:window', $event as MonitorWindow)"
      />
    </div>
    <h2 :data-state="empty ? undefined : overallStatus"><StatusMark :state="overallMark" />{{ overallLabel }}<StatusMark :state="overallMark" /></h2>
    <div class="ag-title-side">
      <div class="account-refresh">
        <RefreshButton
          :loading="loading"
          :countdown="autoRefresh?.enabled.value ? autoRefresh.countdown.value : null"
          :interval="autoRefresh?.intervalSeconds.value"
          @refresh="emit('refresh')"
        />
        <Select
          v-if="autoRefresh"
          class="ag-fill"
          :model-value="autoRefresh.enabled.value ? autoRefresh.intervalSeconds.value : 0"
          :options="refreshOptions"
          :searchable="false"
          :aria-label="t('common.autoRefresh.title')"
          :title="autoRefresh.enabled.value ? t('common.autoRefresh.countdown', { seconds: autoRefresh.countdown.value }) : undefined"
          data-testid="monitor-refresh-interval"
          @update:model-value="chooseInterval(Number($event))"
        />
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Select from '@/components/common/Select.vue'
import StatusMark from './StatusMark.vue'
export type MonitorWindow = '7d' | '15d' | '30d'
/** `partial`: nothing is wrong, but not every channel was checked lately. */
export type OverallStatus = 'operational' | 'degraded' | 'partial'

const props = defineProps<{
  overallStatus: OverallStatus
  /** No channel has been read yet, or there is none: nothing can be said to be fine. */
  empty?: boolean
  intervalSeconds: number
  window: MonitorWindow
  loading: boolean
  autoRefresh?: {
    enabled: { value: boolean }
    intervalSeconds: { value: number }
    countdown: { value: number }
    intervals: readonly number[]
    setEnabled: (v: boolean) => void
    setInterval: (v: number) => void
  }
}>()

const emit = defineEmits<{
  (e: 'update:window', value: MonitorWindow): void
  (e: 'refresh'): void
}>()

const { t } = useI18n()

const windowOptions = computed<{ value: MonitorWindow; label: string }[]>(() => [
  { value: '7d', label: t('channelStatus.windowTab.7d') },
  { value: '15d', label: t('channelStatus.windowTab.15d') },
  { value: '30d', label: t('channelStatus.windowTab.30d') },
])

const overallLabel = computed(() => (props.empty ? t('monitorCommon.notChecked') : t(`channelStatus.overall.${props.overallStatus}`)))
const overallMark = computed(() => (props.empty || props.overallStatus === 'partial' ? 'none' : props.overallStatus === 'operational' ? 'ok' : 'warn'))

/** Off, or every so many seconds: one choice instead of a switch and a list. */
const refreshOptions = computed(() => [
  { value: 0, label: t('accountInsights.refreshInterval.short.off') },
  ...(props.autoRefresh?.intervals ?? []).map((seconds) => ({ value: seconds, label: t('common.autoRefresh.seconds', { n: seconds }) })),
])
function chooseInterval(seconds: number) {
  const auto = props.autoRefresh
  if (!auto) return
  if (seconds > 0) auto.setInterval(seconds)
  if (auto.enabled.value !== seconds > 0) auto.setEnabled(seconds > 0)
}
</script>

<style scoped>
/* The state's own mark stands on both sides of its word, where every other title has the zone's square. */
:root body .monitor-hero > h2:not(#ag)::before, :root body .monitor-hero > h2:not(#ag)::after { content: none; }
</style>
