<template>
  <BaseDialog
    :show="show"
    :title="title"
    width="extra-wide"
    @close="$emit('close')"
  >
    <div class="ag-sections ag-plot-room" data-zone="observe">
      <!-- On its way: the table's own rows in pale lines, one for each model of the channel, so nothing jumps. -->
      <div v-if="loading" class="monitor-detail-waiting" role="status">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-for="row in 1 + (models ?? 1)" :key="row" aria-hidden="true"><span v-for="cell in 7" :key="cell" class="ag-waiting" /></div>
      </div>
      <EmptyState v-else-if="!detail" role="alert" :title="t('channelStatus.detailLoadError')" retry @retry="monitorId != null && load(monitorId)" />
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
            <td :data-label="t('channelStatus.detailColumns.latestStatus')"><span class="monitor-detail-state" :data-state="stateOf(m.latest_status)"><StatusMark :state="stateOf(m.latest_status)" />{{ m.latest_status && !stale ? statusLabel(m.latest_status) : t('monitorCommon.notChecked') }}</span></td>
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
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { monitorState } from '@/components/user/monitor/statusCells'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'

const props = defineProps<{
  show: boolean
  monitorId: number | null
  title: string
  /** How many models the channel checks, as far as the list knows. */
  models?: number
  /** The channel was not checked lately: its last answers are no state of the present. */
  stale?: boolean
}>()

defineEmits<{
  (e: 'close'): void
}>()

const { t } = useI18n()
const appStore = useAppStore()
const { statusLabel, formatLatency, formatPercent, formatMonitorModel } = useChannelMonitorFormat()

const stateOf = (status: Parameters<typeof monitorState>[0]) => (props.stale ? 'none' : monitorState(status))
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
.monitor-detail-waiting > div { display: grid; grid-template-columns: 25% repeat(6, minmax(0, 1fr)); align-items: center; box-sizing: border-box; min-height: var(--ag-row-list); padding-inline: var(--ag-pad-room); }
.monitor-detail-waiting > div + div { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.monitor-detail-waiting > div:nth-of-type(1) { background: var(--ag-paper-2); }
.monitor-detail-waiting .ag-waiting:first-child { margin-inline: 0 auto; }
.monitor-detail-waiting .ag-waiting:last-child { margin-inline: auto 0; }
.monitor-detail-state { display: inline-flex; align-items: center; justify-content: center; gap: var(--ag-space-03); font-weight: 600; }
:root body .monitor-detail-state[data-state='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .monitor-detail-state[data-state='bad']:not(#ag) { color: var(--ag-crit-ink) !important; }
@container plot-room (min-width: 56rem) { :root body .monitor-detail tbody .ag-ranks-name:not(#ag) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
/* On a phone each model is a room: its name on the axis, its six figures in three equal columns, each under its label. */
@container plot-room (max-width: 55.99rem) {
  .monitor-detail-waiting > div { grid-template-columns: repeat(3, minmax(0, 1fr)); min-height: calc(2 * var(--ag-space-05) + 5 * var(--ag-lead-body) + 2 * var(--ag-space-04)); padding: var(--ag-space-05); }
  .monitor-detail-waiting > div:nth-of-type(1) { display: none; }
  .monitor-detail-waiting .ag-waiting:first-child { grid-column: 1 / -1; margin-inline: auto; }
  :root body .monitor-detail > thead:not(#ag):not(#ag) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .monitor-detail > thead > tr > th:not(#ag):not(#ag) { position: static; overflow: visible; }
  :root body .monitor-detail tbody > tr:not(#ag):not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: var(--ag-space-05); row-gap: var(--ag-space-04); }
  :root body .monitor-detail tbody > tr > td:not(#ag):not(#ag) { width: auto; padding: 0; text-align: center; }
  :root body .monitor-detail tbody > tr > td[data-label]:not(#ag)::before { content: attr(data-label); display: block; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
}
</style>
