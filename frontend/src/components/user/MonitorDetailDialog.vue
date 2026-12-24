<template>
  <BaseDialog
    :show="show"
    :title="title"
    width="extra-wide"
    @close="$emit('close')"
  >
    <div class="ag-sections ag-plot-room" data-zone="observe">
      <div v-if="loading" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('common.loading') }}</span></div>
      <EmptyState v-else-if="!detail" role="alert" :title="t('channelStatus.detailLoadError')"><template #action><button type="button" class="btn btn-secondary" @click="monitorId != null && load(monitorId)">{{ t('catalog.reload') }}</button></template></EmptyState>
      <table v-else class="ag-ranks monitor-detail" style="--ag-ranks: 3">
        <thead>
          <tr>
            <th scope="col">{{ t('channelStatus.detailColumns.model') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.latestStatus') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.latestLatency') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.avgLatency7d') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.availability7d') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.availability15d') }}</th>
            <th scope="col">{{ t('channelStatus.detailColumns.availability30d') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in detail.models" :key="m.model">
            <td class="ag-ranks-name" :title="formatMonitorModel(m.model)">{{ formatMonitorModel(m.model) }}</td>
            <td :data-label="t('channelStatus.detailColumns.latestStatus')"><span class="monitor-detail-state" :data-state="monitorState(m.latest_status)"><StatusMark :state="monitorState(m.latest_status)" />{{ m.latest_status ? statusLabel(m.latest_status) : t('monitorCommon.notChecked') }}</span></td>
            <td :data-label="t('channelStatus.detailColumns.latestLatency')">{{ ms(m.latest_latency_ms) }}</td>
            <td :data-label="t('channelStatus.detailColumns.avgLatency7d')">{{ ms(m.avg_latency_7d_ms) }}</td>
            <td :data-label="t('channelStatus.detailColumns.availability7d')">{{ percent(m.availability_7d) }}</td>
            <td :data-label="t('channelStatus.detailColumns.availability15d')">{{ percent(m.availability_15d) }}</td>
            <td :data-label="t('channelStatus.detailColumns.availability30d')">{{ percent(m.availability_30d) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('channelStatus.closeDetail') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  status as fetchChannelMonitorDetail,
  type UserMonitorDetail,
} from '@/api/channelMonitor'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { monitorState } from '@/components/user/monitor/statusCells'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'

const props = defineProps<{
  show: boolean
  monitorId: number | null
  title: string
}>()

defineEmits<{
  (e: 'close'): void
}>()

const { t } = useI18n()
const appStore = useAppStore()
const { statusLabel, formatLatency, formatPercent, formatMonitorModel } = useChannelMonitorFormat()

const ms = (value: number | null | undefined) => (value == null ? '—' : `${formatLatency(value)} ms`)
const percent = (value: number | null | undefined) => (value == null || Number.isNaN(value) ? '—' : formatPercent(value))

const detail = ref<UserMonitorDetail | null>(null)
const loading = ref(false)
let requestVersion = 0

async function load(id: number) {
  const version = ++requestVersion
  detail.value = null
  loading.value = true
  try {
    const result = await fetchChannelMonitorDetail(id)
    if (version === requestVersion) detail.value = result
  } catch (err: unknown) {
    if (version !== requestVersion) return
    appStore.showError(extractApiErrorMessage(err, t('channelStatus.detailLoadError')))
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

watch(
  () => [props.show, props.monitorId] as const,
  ([show, id], _, onCleanup) => {
    onCleanup(() => { requestVersion++ })
    if (!show) {
      detail.value = null
      return
    }
    if (id != null) void load(id)
  },
  { immediate: true },
)
</script>

<style scoped>
.monitor-detail-state { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; }
:root body .monitor-detail-state[data-state='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .monitor-detail-state[data-state='bad']:not(#ag) { color: var(--ag-crit-ink) !important; }
@container plot-room (min-width: 56rem) { :root body .monitor-detail tbody .ag-ranks-name:not(#ag) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
/* On a phone each model is a room: its name on the axis, its six figures in three equal columns, each under its label. */
@container plot-room (max-width: 55.99rem) {
  :root body .monitor-detail > thead:not(#ag):not(#ag) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .monitor-detail > thead > tr > th:not(#ag):not(#ag) { position: static; overflow: visible; }
  :root body .monitor-detail tbody > tr:not(#ag):not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 16px; row-gap: 12px; }
  :root body .monitor-detail tbody > tr > td:not(#ag):not(#ag) { width: auto; padding: 0; text-align: center; }
  :root body .monitor-detail tbody > tr > td[data-label]:not(#ag)::before { content: attr(data-label); display: block; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
}
</style>
