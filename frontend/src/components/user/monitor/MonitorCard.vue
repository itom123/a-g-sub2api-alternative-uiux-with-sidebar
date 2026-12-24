<template>
  <button type="button" class="monitor-row" @click="emit('click')">
    <span class="monitor-lines">
      <strong :title="item.name">{{ item.name }}</strong>
      <!-- 纯配额模式主模型是占位符 "quota"，展示层替换为本地化「配额」标签 -->
      <span class="monitor-note monitor-place" :title="[providerLabel(item.provider), formatMonitorModel(item.primary_model), item.group_name].filter(Boolean).join(' · ')">{{ providerLabel(item.provider) }} · {{ formatMonitorModel(item.primary_model) }}<span v-if="extraModels" :title="t('monitorCommon.extraModelsCount', { n: extraModels })"> +{{ extraModels }}</span><template v-if="item.group_name"> · {{ item.group_name }}</template></span>
    </span>

    <MonitorTimeline class="monitor-strip" :buckets="item.timeline" :countdown-seconds="countdownSeconds" />

    <span class="monitor-lines monitor-reading">
      <MonitorAvailabilityRow :window-label="availabilityLabel" :value="availabilityValue" />
      <span class="monitor-note monitor-facts">
        <span class="monitor-state" :data-state="state"><StatusMark :state="state" />{{ state === 'none' ? t('monitorCommon.notChecked') : statusLabel(item.primary_status) }}</span>
        <template v-if="!lately"> · {{ t('monitorCommon.lastChecked', { time: formatRelativeTime(lastChecked(item.timeline)) }) }}</template>
        <MonitorMetricPair
          v-else
          :primary-label="t('monitorCommon.dialogLatency')"
          :primary-value="item.primary_latency_ms == null ? '' : formatLatency(item.primary_latency_ms)"
          primary-unit="ms"
          :secondary-label="t('monitorCommon.endpointPing')"
          :secondary-value="item.primary_ping_latency_ms == null ? '' : formatLatency(item.primary_ping_latency_ms)"
          secondary-unit="ms"
        />
      </span>
    </span>

    <!-- 配额模式：最新用量/余额快照（服务端已按系统开关剥离，此处 flag 为纵深防御） -->
    <MonitorQuotaView v-if="quotaVisible" :snapshot="item.latest_quota" class="monitor-quota" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserMonitorView } from '@/api/channelMonitor'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import { isChannelMonitorQuotaVisible } from '@/utils/featureFlags'
import MonitorMetricPair from './MonitorMetricPair.vue'
import MonitorAvailabilityRow from './MonitorAvailabilityRow.vue'
import MonitorTimeline from './MonitorTimeline.vue'
import StatusMark from './StatusMark.vue'
import MonitorQuotaView from '@/components/common/MonitorQuotaView.vue'
import { checkedLately, lastChecked, monitorState } from './statusCells'

const props = defineProps<{
  item: UserMonitorView
  window: '7d' | '15d' | '30d'
  availabilityValue: number | null
  countdownSeconds: number
}>()

const emit = defineEmits<{
  (e: 'click'): void
}>()

const { t } = useI18n()
const { statusLabel, providerLabel, formatLatency, formatMonitorModel, formatRelativeTime } = useChannelMonitorFormat()

/** An old answer is no answer: the row says when the channel was last checked instead. */
const lately = computed(() => checkedLately(props.item.timeline, Date.now()))
const state = computed(() => (lately.value ? monitorState(props.item.primary_status) : 'none'))

const quotaVisible = computed(
  () => isChannelMonitorQuotaVisible() && !!props.item.latest_quota
)

const availabilityLabel = computed(() => {
  const win = t(`channelStatus.windowTab.${props.window}`)
  return `${t('monitorCommon.availabilityPrefix')} · ${win}`
})

const extraModels = computed(() => props.item.extra_models?.length ?? 0)
</script>

<style scoped>
:root body .monitor-row:not(#ag) { display: grid; grid-template-columns: var(--monitor-columns, minmax(0, 1fr) 358px minmax(0, 1fr)); align-content: center; align-items: center; gap: 4px 24px; box-sizing: border-box; width: 100%; min-height: 64px; padding: 8px 24px; border: 0 !important; background: var(--ag-paper) !important; text-align: left; }
/* The line between two rows lies in the gap, so every row keeps its height on the module. */
.monitor-row { position: relative; }
.monitor-row + .monitor-row::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
:root body .monitor-row:is(:hover, :focus-visible):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
.monitor-lines { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; }
.monitor-lines > strong { font-size: var(--ag-type-body); font-weight: 600; line-height: 24px; }
/* A name takes one line and so does what it is: every row has the same height. */
.monitor-lines > :is(strong, .monitor-place) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.monitor-note { font-size: var(--ag-type-caption); line-height: 20px; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: anywhere; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.monitor-reading { justify-items: end; text-align: right; }
.monitor-state { display: inline-flex; align-items: center; gap: 8px; height: 20px; vertical-align: top; }
:root body .monitor-state[data-state='warn']:not(#ag) { font-weight: 600; color: var(--ag-warn-ink) !important; }
:root body .monitor-state[data-state='bad']:not(#ag) { font-weight: 600; color: var(--ag-crit-ink) !important; }
/* What is left of a quota stands under the strip, on the same axis. */
:root body .monitor-quota:not(#ag) { grid-column: 2; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 16px; }
:root body .monitor-quota > *:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 16px; margin: 0; overflow: visible; text-align: center; white-space: normal; }
:root body .monitor-quota :deep(*):not(svg, path):not(#ag) { font-size: var(--ag-type-caption); line-height: 20px; margin-block: 0; }
/* Window, bar, share and what is left of its time stand one even step apart. */
:root body .monitor-quota :deep(.gap-1):not(#ag) { gap: 8px; }
:root body .monitor-quota :deep(.gap-1 > span):not(#ag) { width: auto; }
@container monitor-list (max-width: 55.99rem) {
  :root body .monitor-row:not(#ag) { grid-template-columns: minmax(0, 1fr) auto; row-gap: 12px; align-items: start; padding-block: 16px; }
  .monitor-strip { --status-align: space-between; grid-column: 1 / -1; grid-row: 2; }
  :root body .monitor-quota:not(#ag) { grid-column: 1 / -1; }
}
/* On a phone what it is has a line of its own, and the facts are the strip's caption: under it, on the axis. */
@container monitor-list (max-width: 39.99rem) {
  :root body .monitor-row:not(#ag) { row-gap: 0; }
  .monitor-lines { display: contents; }
  .monitor-lines > strong { grid-column: 1; grid-row: 1; }
  :root body .monitor-row :deep(.monitor-availability):not(#ag) { grid-column: 2; grid-row: 1; }
  .monitor-place { grid-column: 1 / -1; grid-row: 2; }
  .monitor-strip { grid-row: 3; margin-top: 12px; }
  .monitor-facts { grid-column: 1 / -1; grid-row: 4; justify-self: center; margin-top: 12px; text-align: center; }
  :root body .monitor-quota:not(#ag) { margin-top: 8px; }
}
@media (max-width: 767px) { :root body .monitor-row:not(#ag) { padding-inline: 16px; } }
</style>
