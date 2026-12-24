<template>
  <!-- Who sent the range's requests. A row narrows the whole page to its platform, then to one group. -->
  <section class="ag-plot-room" data-testid="ops-sources">
    <TitleCard :title="title" />
    <OpsBars v-if="rows.length" fill :rows="rows" @open="open" />
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="loading" size="md" />
      <EmptyState v-else shape="rows" compact :title="failed ? '—' : t('admin.ops.charts.emptyRequest')" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import OpsBars, { type OpsBar } from './OpsBars.vue'
import type { OpsThroughputGroupBreakdownItem, OpsThroughputPlatformBreakdownItem } from '@/api/admin/ops'
import { formatNumber } from '@/utils/format'

const props = defineProps<{
  byPlatform?: OpsThroughputPlatformBreakdownItem[]
  topGroups?: OpsThroughputGroupBreakdownItem[]
  loading?: boolean
  /** Nothing could be read: not the same as no requests. */
  failed?: boolean
  fullscreen?: boolean
}>()
const emit = defineEmits<{
  (e: 'selectPlatform', platform: string): void
  (e: 'selectGroup', groupId: number): void
}>()
const { t } = useI18n()

const byGroup = computed(() => (props.topGroups?.length ?? 0) > 0)
const title = computed(() => t(byGroup.value ? 'admin.ops.sources.byGroup' : 'admin.ops.sources.byPlatform'))
const rows = computed<OpsBar[]>(() => {
  const items = byGroup.value
    ? (props.topGroups ?? []).map((g) => ({ key: String(g.group_id), label: g.group_name || `#${g.group_id}`, count: g.request_count }))
    : (props.byPlatform ?? []).map((p) => ({ key: p.platform, label: p.platform.toUpperCase(), count: p.request_count }))
  const total = items.reduce((sum, item) => sum + item.count, 0)
  return items.map((item) => {
    const share = total > 0 ? (item.count / total) * 100 : 0
    return { key: item.key, label: item.label, title: item.label, text: `${share.toFixed(share >= 10 ? 0 : 1)}%`, value: formatNumber(item.count), share, door: !props.fullscreen }
  })
})

function open(key: string) {
  if (byGroup.value) emit('selectGroup', Number(key))
  else emit('selectPlatform', key)
}
</script>
