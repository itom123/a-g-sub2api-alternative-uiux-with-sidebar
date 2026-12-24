<template>
  <div class="monitor-list" data-testid="monitor-list">
    <!-- On its way: the list's own rows in pale lines, so nothing jumps when they arrive. -->
    <div v-if="loading && items.length === 0" role="status">
      <span class="sr-only">{{ t('common.loading') }}</span>
      <div class="monitor-head" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div>
      <div class="monitor-rows" aria-hidden="true"><div v-for="row in 6" :key="row" class="monitor-waiting-row"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
    </div>
    <EmptyState v-else-if="failed && items.length === 0" role="alert" :title="t('channelStatus.loadError')" retry @retry="emit('reload')" />
    <EmptyState v-else-if="items.length === 0" :title="t('channelStatus.empty.title')" />
    <template v-else>
      <div class="monitor-head" aria-hidden="true">
        <span>{{ t('channelStatus.columns.name') }}</span>
        <span>{{ t('monitorCommon.history60pts', { n: 60 }) }}</span>
        <span>{{ t('monitorCommon.availabilityPrefix') }}</span>
      </div>
      <div class="monitor-rows">
        <MonitorCard
          v-for="item in items"
          :key="item.id"
          :item="item"
          :window="window"
          :availability-value="resolveAvailability(item)"
          :countdown-seconds="countdownSeconds"
          :now="now"
          :stale="failed"
          @click="emit('cardClick', item)"
        />
      </div>
      <!-- One key for every strip above it. -->
      <ul class="ag-rooms monitor-key" data-pair style="--ag-rooms: 4" :aria-label="t('monitorCommon.legend')">
        <li v-for="entry in key" :key="entry.state"><StatusMark :state="entry.state" />{{ entry.label }}</li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserMonitorView, UserMonitorDetail } from '@/api/channelMonitor'
import EmptyState from '@/components/common/EmptyState.vue'
import MonitorCard from './MonitorCard.vue'
import StatusMark from './StatusMark.vue'

const props = defineProps<{
  items: UserMonitorView[]
  window: '7d' | '15d' | '30d'
  countdownSeconds: number
  loading: boolean
  /** The last reading failed. */
  failed?: boolean
  /** The page's clock. */
  now?: number
  detailCache: Record<number, UserMonitorDetail>
}>()

const emit = defineEmits<{
  (e: 'cardClick', item: UserMonitorView): void
  (e: 'reload'): void
}>()

const { t } = useI18n()

const key = computed(() => [
  { state: 'ok' as const, label: t('monitorCommon.status.operational') },
  { state: 'warn' as const, label: t('monitorCommon.status.degraded') },
  { state: 'bad' as const, label: t('monitorCommon.status.failed') },
  { state: 'none' as const, label: t('monitorCommon.notChecked') },
])

function resolveAvailability(item: UserMonitorView): number | null {
  // A channel that was never checked has no share of good checks, not a share of none.
  if (!item.primary_status) return null
  if (props.window === '7d') {
    return item.availability_7d ?? null
  }
  const detail = props.detailCache[item.id]
  if (!detail) return null
  const primary = detail.models.find(m => m.model === item.primary_model)
  if (!primary) return null
  return props.window === '15d' ? primary.availability_15d ?? null : primary.availability_30d ?? null
}
</script>

<style scoped>
/* The name on the left wall, sixty cells on the axis, the availability on the right wall; the head and every row
   (MonitorCard.vue) read the same columns. */
.monitor-list { --monitor-columns: minmax(0, 1fr) 358px minmax(0, 1fr); container: monitor-list / inline-size; min-width: 0; }
/* Waiting, empty and failed stand at one height. */
:root body .monitor-list:not(#ag):not(#ag) { min-height: 0; }
/* The head of a list like any other (contract: tables): 48px, the second paper, the names in ink. */
.monitor-head { display: grid; grid-template-columns: var(--monitor-columns); align-items: center; column-gap: var(--ag-space-06); min-height: var(--ag-band); padding-inline: var(--ag-space-06); border-bottom: 1px solid var(--ag-wall) !important; background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.monitor-head > span { text-align: center; }
.monitor-head > :first-child { text-align: left; }
.monitor-head > :last-child { text-align: right; }
.monitor-rows { display: grid; gap: 1px; background: var(--ag-wall); }
.monitor-waiting-row { display: grid; grid-template-columns: var(--monitor-columns); align-items: center; column-gap: var(--ag-space-06); box-sizing: border-box; min-height: var(--ag-row-list-tall); padding-inline: var(--ag-space-06); background: var(--ag-paper); }
.monitor-waiting-row > .ag-waiting:first-child, .monitor-head > .ag-waiting:first-child { margin-inline: 0 auto; }
.monitor-waiting-row > .ag-waiting:last-child, .monitor-head > .ag-waiting:last-child { margin-inline: auto 0; --ag-wait: 32%; }
:root body .monitor-key:not(#ag) { margin: 0; padding: 1px 0 0; list-style: none; }
:root body .monitor-key > li:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@container monitor-list (max-width: 55.99rem) { .monitor-head { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); } .monitor-waiting-row { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container monitor-list (max-width: 20rem) { .monitor-head { grid-template-columns: auto auto auto; justify-content: space-between; column-gap: var(--ag-space-03); } }
@media (max-width: 767px) { .monitor-head, .monitor-waiting-row { padding-inline: var(--ag-space-05); } }
</style>
