<template>
  <section class="card ag-plot-room">
    <TitleCard
      :title="title || t('usage.endpointDistribution')"
      :left="showSourceToggle ? { value: source, label: t('usage.endpoint'), options: [{ value: 'inbound', label: t('usage.inbound') }, { value: 'upstream', label: t('usage.upstream') }, { value: 'path', label: t('usage.path') }] } : undefined"
      :right="showMetricToggle ? { value: metric, label: t('admin.dashboard.metricMeasure'), options: [{ value: 'tokens', label: t('admin.dashboard.metricTokens') }, { value: 'actual_cost', label: t('admin.dashboard.metricActualCost') }] } : undefined"
      @update:left="emit('update:source', $event as EndpointSource)"
      @update:right="emit('update:metric', $event as DistributionMetric)"
    />
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <DistributionList
      v-else-if="displayEndpointStats.length"
      :rows="rows"
      :name-head="t('usage.endpoint')"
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
import type { EndpointStat, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'
type EndpointSource = 'inbound' | 'upstream' | 'path'

const props = withDefaults(
  defineProps<{
    endpointStats: EndpointStat[]
    upstreamEndpointStats?: EndpointStat[]
    endpointPathStats?: EndpointStat[]
    loading?: boolean
    title?: string
    metric?: DistributionMetric
    source?: EndpointSource
    showMetricToggle?: boolean
    showSourceToggle?: boolean
    enableBreakdown?: boolean
    showAccountCost?: boolean
    startDate?: string
    endDate?: string
    filters?: Record<string, any>
  }>(),
  {
    upstreamEndpointStats: () => [],
    endpointPathStats: () => [],
    loading: false,
    title: '',
    metric: 'tokens',
    source: 'inbound',
    showMetricToggle: false,
    showSourceToggle: false,
    enableBreakdown: true,
    showAccountCost: true
  }
)

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
  'update:source': [value: EndpointSource]
}>()

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)

const toggleBreakdown = async (endpoint: string) => {
  if (expandedKey.value === endpoint) {
    expandedKey.value = null
    return
  }
  expandedKey.value = endpoint
  breakdownLoading.value = true
  breakdownItems.value = []
  try {
    const res = await getUserBreakdown({
      ...props.filters,
      start_date: props.startDate,
      end_date: props.endDate,
      endpoint,
      endpoint_type: props.source,
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const displayEndpointStats = computed(() => {
  const sourceStats = props.source === 'upstream'
    ? props.upstreamEndpointStats
    : props.source === 'path'
      ? props.endpointPathStats
      : props.endpointStats
  if (!sourceStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...sourceStats].sort((a, b) => b[metricKey] - a[metricKey])
})

const heads = computed(() => [t('admin.dashboard.requests'), t('admin.dashboard.tokens'), t('admin.dashboard.actual'), ...(props.showAccountCost ? [t('admin.dashboard.accountCost')] : []), t('admin.dashboard.standard')])
const value = (item: EndpointStat) => Math.max(0, Number(props.metric === 'actual_cost' ? item.actual_cost : item.total_tokens) || 0)
const rows = computed(() => {
  const total = displayEndpointStats.value.reduce((sum, item) => sum + value(item), 0)
  return displayEndpointStats.value.map((item) => {
    const share = total > 0 ? value(item) / total * 100 : 0
    return {
      key: item.endpoint, name: item.endpoint, share, shareText: share > 0 && share < 0.1 ? '<0.1%' : `${share.toFixed(1)}%`, expandable: props.enableBreakdown,
      cells: [formatNumber(item.requests), formatTokens(item.total_tokens), money(item.actual_cost), ...(props.showAccountCost ? [money(item.account_cost)] : []), money(item.cost)],
    }
  })
})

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
  return value.toLocaleString()
}

const money = (value: number | null | undefined): string => value == null ? '—' : `¥${cnyCost(value)}`
</script>
