<template>
  <section class="card ag-plot-room">
    <TitleCard
      :title="t('admin.dashboard.groupDistribution')"
      :right="showMetricToggle ? { value: metric, label: t('admin.dashboard.metricMeasure'), options: [{ value: 'tokens', label: t('admin.dashboard.metricTokens') }, { value: 'actual_cost', label: t('admin.dashboard.metricActualCost') }] } : undefined"
      @update:right="emit('update:metric', $event as DistributionMetric)"
    />
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <DistributionList
      v-else-if="displayGroupStats.length"
      data-testid="group-share-bars"
      :rows="rows"
      :name-head="t('admin.dashboard.group')"
      :share-head="t('admin.dashboard.modelShare')"
      :heads="heads"
      :expanded="expandedKey"
      @toggle="toggleBreakdown"
    >
      <template #breakdown><UserBreakdownSubTable :items="breakdownItems" :loading="breakdownLoading" :show-account-cost="showAccountCost" :label-colspan="2" /></template>
    </DistributionList>
    <div v-else class="ag-room-state"><EmptyState shape="rows" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
  </section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { cnyCost } from '@/utils/currency'

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DistributionList from './DistributionList.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { GroupStat, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'

const props = withDefaults(defineProps<{
  groupStats: GroupStat[]
  loading?: boolean
  metric?: DistributionMetric
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), {
  loading: false,
  metric: 'tokens',
  showMetricToggle: false,
  enableBreakdown: true,
  showAccountCost: true,
})

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
}>()

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)

const toggleBreakdown = async (key: string) => {
  if (expandedKey.value === key) {
    expandedKey.value = null
    return
  }
  expandedKey.value = key
  breakdownLoading.value = true
  breakdownItems.value = []
  try {
    const res = await getUserBreakdown({
      ...props.filters,
      start_date: props.startDate,
      end_date: props.endDate,
      group_id: Number(key.slice('group-'.length)),
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const displayGroupStats = computed(() => {
  if (!props.groupStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...props.groupStats].sort((a, b) => toFiniteNumber(b[metricKey]) - toFiniteNumber(a[metricKey]))
})

const metricValue = (group: GroupStat) => Math.max(0, toFiniteNumber(props.metric === 'actual_cost' ? group.actual_cost : group.total_tokens))
const metricTotal = computed(() => displayGroupStats.value.reduce((sum, group) => sum + metricValue(group), 0))
/** A group's share of the chosen metric, 0–100. */
const groupShare = (group: GroupStat) => metricTotal.value > 0 ? metricValue(group) / metricTotal.value * 100 : 0
const formatShare = (value: number) => value > 0 && value < 0.1 ? '<0.1%' : `${value.toFixed(1)}%`
const groupName = (group: GroupStat) => group.group_name || (group.group_id > 0 ? String(group.group_id) : t('admin.dashboard.noGroup'))

const heads = computed(() => [t('admin.dashboard.requests'), t('admin.dashboard.tokens'), t('admin.dashboard.actual'), ...(props.showAccountCost ? [t('admin.dashboard.accountCost')] : []), t('admin.dashboard.standard')])
const rows = computed(() => displayGroupStats.value.map((group) => ({
  key: `group-${group.group_id}`, name: groupName(group), share: groupShare(group), shareText: formatShare(groupShare(group)),
  expandable: props.enableBreakdown && group.group_id > 0,
  cells: [formatNumber(group.requests), formatTokens(group.total_tokens), money(group.actual_cost), ...(props.showAccountCost ? [money(group.account_cost)] : []), money(group.cost)],
})))

const formatTokens = (value: number): string => {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const formatNumber = (value: number): string => {
  return toFiniteNumber(value).toLocaleString()
}

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const money = (value: number | null | undefined): string => value == null ? '—' : `¥${cnyCost(value)}`
</script>
