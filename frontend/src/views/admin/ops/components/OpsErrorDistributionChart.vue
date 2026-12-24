<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsDashboardOverview, OpsErrorDistributionResponse } from '@/api/admin/ops'
import type { ChartState } from '../types'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import { formatNumber } from '@/utils/format'
import OpsBars, { type OpsBar } from './OpsBars.vue'

interface Props {
  data: OpsErrorDistributionResponse | null
  loading: boolean
  /** Nothing could be read: not the same as no errors. */
  failed?: boolean
  /** The counts the bars leave out: what succeeded, and what upstream limited (429) or refused for load (529). */
  overview?: OpsDashboardOverview | null
}

const props = defineProps<Props>()
const { t } = useI18n()

const totalSlaErrors = computed(() =>
  (props.data?.items ?? []).reduce((total, item) => total + Number(item.sla || 0), 0)
)

const hasData = computed(() => totalSlaErrors.value > 0)

const state = computed<ChartState>(() => {
  if (hasData.value) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

/** The range's client-visible errors by where they came from, the most common first. */
const categories = computed<OpsBar[]>(() => {
  let upstream = 0 // 502, 503, 504
  let client = 0 // 4xx
  let system = 0 // 500
  let other = 0

  for (const item of props.data?.items || []) {
    const code = Number(item.status_code || 0)
    const count = Number(item.sla || 0)
    if (!Number.isFinite(code) || !Number.isFinite(count)) continue

    if ([502, 503, 504].includes(code)) upstream += count
    else if (code >= 400 && code < 500) client += count
    else if (code === 500) system += count
    else other += count
  }

  return [
    { key: 'upstream', count: upstream },
    { key: 'client', count: client },
    { key: 'system', count: system },
    { key: 'other', count: other }
  ]
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ key, count }) => {
      const share = (count / totalSlaErrors.value) * 100
      return { key, label: t(`admin.ops.${key}`), text: `${share.toFixed(share >= 10 ? 0 : 1)}%`, value: formatNumber(count), share }
    })
})

const succeeded = computed(() => props.overview?.success_count)
const limited = computed(() => (props.overview ? (props.overview.upstream_429_count ?? 0) + (props.overview.upstream_529_count ?? 0) : undefined))
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-error-classes">
    <TitleCard :title="t('admin.ops.errorDistribution')">
      <template #left><span v-if="succeeded != null" class="ag-title-word break-keep" data-testid="ops-succeeded">{{ t('admin.ops.successCount') }} {{ formatNumber(succeeded) }}</span></template>
      <template #right><span v-if="limited != null" class="ag-title-word break-keep" data-testid="ops-upstream-limited">429/529 {{ formatNumber(limited) }}</span></template>
    </TitleCard>
    <OpsBars v-if="state === 'ready'" fill :rows="categories" />
    <div v-else class="ag-room-state">
      <LoadingSpinner v-if="state === 'loading'" size="md" />
      <EmptyState v-else shape="rows" compact :title="failed ? '—' : t('admin.ops.charts.emptyError')" />
    </div>
  </section>
</template>
