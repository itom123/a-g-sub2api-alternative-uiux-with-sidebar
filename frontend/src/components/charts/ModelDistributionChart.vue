<template>
  <section class="card ag-plot-room">
    <!-- One heading; the switch at its left names the views (owner, 7 December 2026: the heading repeated the view's long name). -->
    <TitleCard
      :title="enableRankingView ? t('admin.dashboard.usageBreakdownTitle') : t('admin.dashboard.modelDistribution')"
      :left="leftChoice"
      :right="sourceChoice && enableRankingView ? sourceChoice : showMetricToggle ? { value: metric, label: t('admin.dashboard.metricMeasure'), options: [{ value: 'tokens', label: t('admin.dashboard.metricTokens') }, { value: 'actual_cost', label: t('admin.dashboard.metricActualCost') }] } : undefined"
      @update:left="chooseLeft"
      @update:right="chooseRight"
    />
    <div v-if="activeView === 'model_distribution' ? loading : rankingLoading" class="ag-room-state"><LoadingSpinner /></div>
    <p v-else-if="activeView === 'spending_ranking' && rankingError" class="ag-room-state">{{ t('admin.dashboard.failedToLoad') }}</p>
    <DistributionList
      v-else-if="rows.length"
      :rows="rows"
      :name-head="t(activeView === 'model_distribution' ? 'admin.dashboard.model' : 'admin.dashboard.spendingRankingUser')"
      :share-head="t('admin.dashboard.modelShare')"
      :heads="heads"
      :expanded="expandedKey"
      @toggle="openRow"
    >
      <template #breakdown><UserBreakdownSubTable :items="breakdownItems" :loading="breakdownLoading" :show-account-cost="showAccountCost" :label-colspan="2" /></template>
    </DistributionList>
    <div v-else class="ag-room-state"><EmptyState shape="rows" compact :title="t('admin.dashboard.noDataAvailable')" /></div>
  </section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { cnyCost } from '@/utils/currency'

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DistributionList from './DistributionList.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { ModelStat, UserSpendingRankingItem, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'
type ModelSource = 'requested' | 'upstream' | 'mapping'
type RankingDisplayItem = UserSpendingRankingItem & { isOther?: boolean }
const props = withDefaults(defineProps<{
  /** The models by the name in `source`. Where a page holds all three lists it gives the other two as well. */
  modelStats: ModelStat[]
  upstreamModelStats?: ModelStat[]
  mappingModelStats?: ModelStat[]
  source?: ModelSource
  enableRankingView?: boolean
  rankingItems?: UserSpendingRankingItem[]
  rankingTotalActualCost?: number
  rankingTotalRequests?: number
  rankingTotalTokens?: number
  loading?: boolean
  metric?: DistributionMetric
  showSourceToggle?: boolean
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  rankingLoading?: boolean
  rankingError?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), {
  upstreamModelStats: undefined,
  mappingModelStats: undefined,
  source: 'requested',
  enableRankingView: false,
  rankingItems: () => [],
  rankingTotalActualCost: 0,
  rankingTotalRequests: 0,
  rankingTotalTokens: 0,
  loading: false,
  metric: 'tokens',
  showSourceToggle: false,
  showMetricToggle: false,
  enableBreakdown: true,
  showAccountCost: true,
  rankingLoading: false,
  rankingError: false
})

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)
// An open row holds the users of a model by the old name.
watch(() => props.source, () => { expandedKey.value = null })

const toggleBreakdown = async (id: string) => {
  const key = `model-${id}`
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
      model: id,
      model_source: props.source,
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
  'update:source': [value: ModelSource]
  'ranking-click': [item: UserSpendingRankingItem]
}>()

const activeView = ref<'model_distribution' | 'spending_ranking'>('model_distribution')

const displayModelStats = computed(() => {
  const sourceStats = props.source === 'upstream'
    ? props.upstreamModelStats ?? props.modelStats
    : props.source === 'mapping'
      ? props.mappingModelStats ?? props.modelStats
      : props.modelStats
  if (!sourceStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...sourceStats].sort((a, b) => toFiniteNumber(b[metricKey]) - toFiniteNumber(a[metricKey]))
})

const modelTotal = computed(() => displayModelStats.value.reduce((sum, model) => sum + modelValue(model), 0))
const modelValue = (model: ModelStat) => Math.max(0, toFiniteNumber(props.metric === 'actual_cost' ? model.actual_cost : model.total_tokens))
const modelShare = (model: ModelStat) => modelTotal.value > 0 ? modelValue(model) / modelTotal.value * 100 : 0
const rankingTotal = computed(() => rankingDisplayItems.value.reduce((sum, item) => sum + toFiniteNumber(item.actual_cost), 0))
const rankingShare = (item: RankingDisplayItem) => rankingTotal.value > 0 ? Math.max(0, toFiniteNumber(item.actual_cost)) / rankingTotal.value * 100 : 0
const formatShare = (value: number) => value > 0 && value < 0.1 ? '<0.1%' : `${value.toFixed(1)}%`

const otherRankingItem = computed<RankingDisplayItem | null>(() => {
  if (!props.rankingItems?.length) return null

  const rankedActualCost = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.actual_cost), 0)
  const rankedRequests = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.requests), 0)
  const rankedTokens = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.tokens), 0)

  const otherActualCost = Math.max((props.rankingTotalActualCost || 0) - rankedActualCost, 0)
  const otherRequests = Math.max((props.rankingTotalRequests || 0) - rankedRequests, 0)
  const otherTokens = Math.max((props.rankingTotalTokens || 0) - rankedTokens, 0)

  if (otherActualCost <= 0.000001 && otherRequests <= 0 && otherTokens <= 0) return null

  return {
    user_id: 0,
    email: '',
    username: '',
    actual_cost: otherActualCost,
    requests: otherRequests,
    tokens: otherTokens,
    isOther: true
  }
})

const rankingDisplayItems = computed<RankingDisplayItem[]>(() => {
  if (!props.rankingItems?.length) return []
  return otherRankingItem.value
    ? [...props.rankingItems, otherRankingItem.value]
    : [...props.rankingItems]
})

/** Which name the models go by. */
const sourceChoice = computed(() => props.showSourceToggle && activeView.value === 'model_distribution'
  ? { value: props.source as string, label: t('admin.dashboard.modelSource'), testid: 'model-source', options: [{ value: 'requested', label: t('usage.requestedModel') }, { value: 'upstream', label: t('usage.upstreamModel') }, { value: 'mapping', label: t('usage.mapping') }] }
  : undefined)
/** One control on the left: which list, where there are two; else which name the models go by. Beside the choice of the list that name stands on the right. */
const leftChoice = computed(() => props.enableRankingView
  ? { value: activeView.value as string, label: t('admin.dashboard.viewSwitch'), options: [{ value: 'model_distribution', label: t('admin.dashboard.viewModelDistribution') }, { value: 'spending_ranking', label: t('admin.dashboard.viewSpendingRanking') }] }
  : sourceChoice.value)
function chooseLeft(value: string) {
  if (props.enableRankingView) activeView.value = value as typeof activeView.value
  else emit('update:source', value as ModelSource)
}
function chooseRight(value: string) {
  if (sourceChoice.value && props.enableRankingView) emit('update:source', value as ModelSource)
  else emit('update:metric', value as DistributionMetric)
}
const heads = computed(() => activeView.value === 'spending_ranking'
  ? [t('admin.dashboard.spendingRankingRequests'), t('admin.dashboard.spendingRankingTokens'), t('admin.dashboard.spendingRankingSpend')]
  : [t('admin.dashboard.requests'), t('admin.dashboard.tokens'), t('admin.dashboard.actual'), ...(props.showAccountCost ? [t('admin.dashboard.accountCost')] : []), t('admin.dashboard.standard')])
const rows = computed(() => activeView.value === 'spending_ranking'
  ? rankingDisplayItems.value.map((item, index) => ({
    key: item.isOther ? 'others' : `user-${index}`, name: getRankingRowLabel(item), share: rankingShare(item), shareText: formatShare(rankingShare(item)), expandable: !item.isOther, leads: true,
    cells: [formatNumber(item.requests), formatTokens(item.tokens), money(item.actual_cost)],
  }))
  : displayModelStats.value.map((model) => ({
    key: `model-${model.model}`, name: model.model, share: modelShare(model), shareText: formatShare(modelShare(model)), expandable: props.enableBreakdown,
    cells: [formatNumber(model.requests), formatTokens(model.total_tokens), money(model.actual_cost), ...(props.showAccountCost ? [money(model.account_cost)] : []), money(model.cost)],
  })))
/** A model opens its users in place; a user opens their own records. */
function openRow(key: string) {
  if (activeView.value === 'model_distribution') return void toggleBreakdown(key.slice('model-'.length))
  const item = rankingDisplayItems.value[Number(key.slice('user-'.length))]
  if (item && !item.isOther) emit('ranking-click', item)
}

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

const getRankingUserLabel = (item: UserSpendingRankingItem): string => {
  if (item.username?.trim()) return item.username.trim()
  if (item.email?.trim()) return item.email.trim()
  return t('admin.redeem.userPrefix', { id: item.user_id })
}

const getRankingRowLabel = (item: RankingDisplayItem): string => {
  if (item.isOther) return t('admin.dashboard.spendingRankingOther')
  return getRankingUserLabel(item)
}

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const money = (value: number | null | undefined): string => value == null ? '—' : `¥${cnyCost(value)}`
</script>
