<template>
  <BaseDialog
    :show="show"
    :title="t('admin.channelMonitor.runResultTitle')"
    width="wide"
    @close="$emit('close')"
  >
    <!-- Model, time, state; what the upstream answered and what quota is left stand under the row they belong to. -->
    <div class="ag-sections" data-zone="observe">
      <ul class="monitor-results">
        <li v-for="r in results" :key="r.model">
          <strong :title="formatMonitorModel(r.model)">{{ formatMonitorModel(r.model) }}</strong>
          <span>{{ r.latency_ms == null ? '—' : `${formatLatency(r.latency_ms)} ms` }}</span>
          <span class="monitor-result-state" :data-state="monitorState(r.status)"><StatusMark :state="monitorState(r.status)" />{{ statusLabel(r.status) }}</span>
          <p v-if="r.message">{{ r.message }}</p>
          <MonitorQuotaView v-if="r.quota" :snapshot="r.quota" />
        </li>
      </ul>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { CheckResult } from '@/api/admin/channelMonitor'
import BaseDialog from '@/components/common/BaseDialog.vue'
import MonitorQuotaView from '@/components/common/MonitorQuotaView.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { monitorState } from '@/components/user/monitor/statusCells'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'

defineProps<{
  show: boolean
  results: CheckResult[]
}>()

defineEmits<{
  (e: 'close'): void
}>()

const { t } = useI18n()
const { statusLabel, formatLatency, formatMonitorModel } = useChannelMonitorFormat()
</script>

<style scoped>
.monitor-results { display: grid; gap: var(--ag-gap-wall); margin: 0; padding: 0; list-style: none; }
/* The soft line lies in the gap, so every row keeps its height. */
.monitor-results > li + li::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
.monitor-results > li { position: relative; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr); align-items: center; align-content: center; gap: var(--ag-space-02) var(--ag-space-05); min-height: var(--ag-row-list-tall); padding: var(--ag-space-04) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
.monitor-results strong { overflow: hidden; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: start; text-overflow: ellipsis; white-space: nowrap; }
.monitor-result-state { display: inline-flex; align-items: center; justify-content: flex-end; gap: var(--ag-space-03); font-weight: 600; white-space: nowrap; }
:root body .monitor-result-state[data-state='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .monitor-result-state:is([data-state='bad'], [data-state='issue']):not(#ag) { color: var(--ag-crit-ink) !important; }
.monitor-results > li > :nth-child(n + 4) { grid-column: 1 / -1; min-width: 0; text-align: start; }
:root body .monitor-results > li > p:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* A quota begins at the row's own edge: window, bar, share and what is left of its time stand one even step apart. */
:root body .monitor-results :deep(.gap-1):not(#ag) { gap: var(--ag-space-03); }
:root body .monitor-results :deep(.gap-1 > span):not(#ag) { width: auto; padding-inline: 0; }
@media (max-width: 767px) {
  .monitor-results > li { grid-template-columns: minmax(0, 1fr) auto; padding-inline: var(--ag-space-05); }
  .monitor-results strong { grid-column: 1 / -1; }
  .monitor-results > li > span:first-of-type { text-align: start; }
}
</style>
