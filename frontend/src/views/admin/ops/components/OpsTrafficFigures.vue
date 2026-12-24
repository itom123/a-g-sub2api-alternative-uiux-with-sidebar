<template>
  <!-- Traffic: the range's totals outside, what is flowing now inside. The control sets the window the two live figures
       are read over; it stands at the left, as every range on this page does. -->
  <div class="ag-section" data-testid="ops-traffic">
    <TitleCard :title="t('admin.ops.realtime.traffic')">
      <template #left>
        <Select
          v-if="!props.fullscreen"
          class="ag-fill"
          :aria-label="t('admin.ops.realtime.title')"
          :model-value="realtimeWindow"
          :options="windowOptions"
          :searchable="false"
          @update:model-value="realtimeWindow = $event as RealtimeWindow"
        />
      </template>
    </TitleCard>
    <dl class="ag-rooms ag-figures ops-traffic" data-pair style="--ag-rooms: 4" data-testid="ops-realtime">
      <div v-for="figure in figures" :key="figure.key" :data-figure="figure.key">
        <dt>{{ figure.label }}</dt>
        <dd><GlitchValue :value="figure.value" /></dd>
        <dd class="ag-figure-note"><span v-for="part in figure.notes" :key="part">{{ part }}</span></dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GlitchValue from '@/components/common/GlitchValue.vue'
import Select from '@/components/common/Select.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import { opsAPI, type OpsDashboardOverview, type OpsRealtimeTrafficSummary } from '@/api/admin/ops'
import { useAdminSettingsStore } from '@/stores'
import { formatNumber } from '@/utils/format'
import { formatRate } from '../utils/opsReadings'

type RealtimeWindow = '1min' | '5min' | '30min' | '1h'

const props = defineProps<{
  overview?: OpsDashboardOverview | null
  platform: string
  groupId: number | null
  timeRange: string
  loading: boolean
  autoRefreshEnabled?: boolean
  autoRefreshCountdown?: number
  fullscreen?: boolean
}>()

const { t } = useI18n()
const adminSettingsStore = useAdminSettingsStore()

const realtimeWindow = ref<RealtimeWindow>('1min')

const REALTIME_WINDOW_MINUTES: Record<RealtimeWindow, number> = { '1min': 1, '5min': 5, '30min': 30, '1h': 60 }
const TOOLBAR_RANGE_MINUTES: Record<string, number> = { '5m': 5, '30m': 30, '1h': 60, '6h': 6 * 60, '24h': 24 * 60 }

const windowOptions = computed(() => {
  const toolbarMinutes = TOOLBAR_RANGE_MINUTES[props.timeRange] ?? 60
  return (['1min', '5min', '30min', '1h'] as const)
    .filter((w) => REALTIME_WINDOW_MINUTES[w] <= toolbarMinutes)
    .map((w) => ({ value: w, label: t(`admin.ops.realtime.windows.${w}`) }))
})

watch(
  () => props.timeRange,
  () => {
    // The realtime window must be inside the toolbar window; reset to keep UX predictable.
    realtimeWindow.value = '1min'
    // Keep realtime traffic consistent with toolbar changes even when the window is already 1min.
    loadRealtimeTrafficSummary()
  }
)

const realtimeTrafficSummary = ref<OpsRealtimeTrafficSummary | null>(null)
/** The question on its way, so the same one is not asked twice and only the latest answer is shown. */
let asking: { of: string } | null = null

function makeZeroRealtimeTrafficSummary(): OpsRealtimeTrafficSummary {
  const now = new Date().toISOString()
  return {
    window: realtimeWindow.value,
    start_time: now,
    end_time: now,
    platform: props.platform,
    group_id: props.groupId,
    qps: { current: 0, peak: 0, avg: 0 },
    tps: { current: 0, peak: 0, avg: 0 }
  }
}

async function loadRealtimeTrafficSummary() {
  const of = [realtimeWindow.value, props.platform, props.groupId].join('|')
  if (asking?.of === of) return
  if (!adminSettingsStore.opsRealtimeMonitoringEnabled) {
    asking = null
    realtimeTrafficSummary.value = makeZeroRealtimeTrafficSummary()
    return
  }
  const question = { of }
  asking = question
  try {
    const res = await opsAPI.getRealtimeTrafficSummary(realtimeWindow.value, props.platform, props.groupId)
    if (asking !== question) return
    if (res && res.enabled === false) {
      adminSettingsStore.setOpsRealtimeMonitoringEnabledLocal(false)
    }
    realtimeTrafficSummary.value = res?.summary ?? null
  } catch (err) {
    if (asking !== question) return
    console.error('[OpsTrafficFigures] Failed to load realtime traffic summary', err)
    realtimeTrafficSummary.value = null
  } finally {
    if (asking === question) asking = null
  }
}
/** The page's refresh button reads the live figures at once, before the slower parts answer. */
defineExpose({ reload: loadRealtimeTrafficSummary })

watch(
  () => [realtimeWindow.value, props.platform, props.groupId] as const,
  () => {
    loadRealtimeTrafficSummary()
  },
  { immediate: true }
)

watch(
  () => adminSettingsStore.opsRealtimeMonitoringEnabled,
  (enabled) => {
    if (!enabled) {
      // Keep UI stable when realtime monitoring is turned off.
      realtimeTrafficSummary.value = makeZeroRealtimeTrafficSummary()
    } else {
      loadRealtimeTrafficSummary()
    }
  },
  { immediate: true }
)

// Realtime traffic refresh follows the parent (OpsDashboard) refresh cadence.
watch(
  () => [props.autoRefreshEnabled, props.autoRefreshCountdown, props.loading] as const,
  ([enabled, countdown, loading]) => {
    if (!enabled) return
    if (loading) return
    // Treat countdown reset (or reaching 0) as a refresh boundary.
    if (countdown === 0) {
      loadRealtimeTrafficSummary()
    }
  }
)

/** A total that could not be read is a dash; zero is a reading. */
const total = (value: number | null | undefined) => (value == null ? '—' : formatNumber(value))
const figures = computed(() => {
  const live = realtimeTrafficSummary.value
  const around = (rate: { peak: number; avg: number } | undefined) => [`${t('admin.ops.peak')} ${formatRate(rate?.peak)}`, `${t('admin.ops.average')} ${formatRate(rate?.avg)}`]
  return [
    { key: 'requests', label: t('admin.ops.requests'), value: total(props.overview?.request_count_total), notes: [] as string[] },
    { key: 'qps', label: t('admin.ops.realtime.qps'), value: formatRate(live?.qps?.current), notes: around(live?.qps) },
    { key: 'tps', label: t('admin.ops.realtime.tps'), value: formatRate(live?.tps?.current), notes: around(live?.tps) },
    { key: 'tokens', label: t('admin.ops.tokens'), value: total(props.overview?.token_consumed), notes: [] as string[] }
  ]
})
</script>

<style scoped>
/* Names stand on one line and figures on the next, whether or not a note follows. */
:root body .ops-traffic > div:not(#ag) { justify-content: flex-start; min-height: 0; padding-block: var(--ag-space-06); }
:root body .ops-traffic .ag-figure-note:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-04); min-height: var(--ag-lead-caption); }
.ops-traffic .ag-figure-note > span { white-space: nowrap; }
</style>
