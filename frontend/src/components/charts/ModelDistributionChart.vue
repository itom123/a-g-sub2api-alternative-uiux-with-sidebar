<template>
  <div class="card p-4" :class="{ 'ag-distribution-wide': fullWidth }">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <!-- One stable heading; the view switch names the views (owner, 7 December 2026: the heading repeated the selected
           view's long name, and the switch repeated it again as a full-width bar). -->
      <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
        {{ enableRankingView ? t('admin.dashboard.usageBreakdownTitle') : t('admin.dashboard.modelDistribution') }}
      </h3>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <div
          v-if="showSourceToggle"
          class="ag-segmented ag-segmented-sm"
          role="group"
          :aria-label="t('admin.dashboard.modelSource')"
        >
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="source === 'requested'"
            :class="source === 'requested'
              ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
            @click="emit('update:source', 'requested')"
          >
            {{ t('usage.requestedModel') }}
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="source === 'upstream'"
            :class="source === 'upstream'
              ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
            @click="emit('update:source', 'upstream')"
          >
            {{ t('usage.upstreamModel') }}
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="source === 'mapping'"
            :class="source === 'mapping'
              ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
            @click="emit('update:source', 'mapping')"
          >
            {{ t('usage.mapping') }}
          </button>
        </div>
        <div
          v-if="showMetricToggle"
          class="ag-segmented ag-segmented-sm"
          role="group"
          :aria-label="t('admin.dashboard.metricMeasure')"
        >
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="metric === 'tokens'"
            :class="metric === 'tokens'
              ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
            @click="emit('update:metric', 'tokens')"
          >
            {{ t('admin.dashboard.metricTokens') }}
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="metric === 'actual_cost'"
            :class="metric === 'actual_cost'
              ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
            @click="emit('update:metric', 'actual_cost')"
          >
            {{ t('admin.dashboard.metricActualCost') }}
          </button>
        </div>
        <div v-if="enableRankingView" class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('admin.dashboard.viewSwitch')">
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="activeView === 'model_distribution'"
            :class="
              activeView === 'model_distribution'
                ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
                : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            "
            :title="t('admin.dashboard.viewModelDistributionFull')"
            @click="activeView = 'model_distribution'"
          >
            {{ t('admin.dashboard.viewModelDistribution') }}
          </button>
          <button
            type="button"
            class="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
            :aria-pressed="activeView === 'spending_ranking'"
            :class="
              activeView === 'spending_ranking'
                ? 'bg-white text-gray-900 shadow-sm dark:bg-dark-700 dark:text-white'
                : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            "
            :title="t('admin.dashboard.viewSpendingRankingFull')"
            @click="activeView = 'spending_ranking'"
          >
            {{ t('admin.dashboard.viewSpendingRanking') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="activeView === 'model_distribution' && loading" class="flex h-48 items-center justify-center">
      <LoadingSpinner />
    </div>
    <div
      v-else-if="activeView === 'model_distribution' && displayModelStats.length > 0"
      class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6"
      :class="{ 'ag-model-distribution-compact': !fullWidth }"
    >
      <div v-if="!fullWidth" class="ag-distribution-mini shrink-0">
        <div v-for="(model, index) in displayModelStats" :key="model.model">
          <div class="mb-1 flex justify-between gap-2"><span class="break-words">{{ model.model }}</span><span>{{ formatShare(modelShare(model)) }}</span></div>
          <ModelShareMeter :share="modelShare(model)" :index="index" :label="`${model.model}: ${formatShare(modelShare(model))}`" />
        </div>
      </div>
      <div class="ag-distribution-body w-full min-w-0 flex-1 overflow-auto">
        <table class="ag-distribution-table w-full text-xs">
          <thead>
            <tr class="text-gray-500 dark:text-gray-400">
              <th class="pb-2 text-left">{{ t('admin.dashboard.model') }}</th>
              <th v-if="fullWidth" class="pb-2 text-left">{{ t('admin.dashboard.modelShare') }} · {{ t(metric === 'tokens' ? 'admin.dashboard.tokens' : 'admin.dashboard.actual') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" class="pb-2 text-right">{{ t('admin.dashboard.accountCost') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(model, index) in displayModelStats" :key="model.model">
              <tr
                class="border-t border-gray-100 transition-colors dark:border-dark-700"
                :class="enableBreakdown ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @click="enableBreakdown && toggleBreakdown('model', model.model)"
              >
                <td
                  class="whitespace-normal break-words py-1.5 font-medium"
                  :class="[enableBreakdown ? 'text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300' : 'text-gray-900 dark:text-white']"
                  :data-label="t('admin.dashboard.model')"
                  :title="model.model"
                >
                  <button
                    v-if="enableBreakdown"
                    type="button"
                    class="ag-distribution-trigger"
                    :aria-expanded="expandedKey === `model-${model.model}`"
                  >
                    <Icon :name="expandedKey === `model-${model.model}` ? 'chevronDown' : 'chevronRight'" size="xs" />
                    <span>{{ model.model }}</span>
                  </button>
                  <span v-else>{{ model.model }}</span>
                </td>
                <td v-if="fullWidth" class="ag-share-cell" :data-label="`${t('admin.dashboard.modelShare')} · ${t(metric === 'tokens' ? 'admin.dashboard.tokens' : 'admin.dashboard.actual')}`">
                  <ModelShareMeter :share="modelShare(model)" :index="index" :label="`${model.model}: ${formatShare(modelShare(model))}`" />
                  <span>{{ formatShare(modelShare(model)) }}</span>
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.requests')">
                  {{ formatNumber(model.requests) }}
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.tokens')">
                  {{ formatTokens(model.total_tokens) }}
                </td>
                <td class="py-1.5 text-right text-green-600 dark:text-green-400" :data-label="t('admin.dashboard.actual')">
                  ¥{{ formatCost(model.actual_cost) }}
                </td>
                <td v-if="showAccountCost" class="py-1.5 text-right text-orange-500 dark:text-orange-400" :data-label="t('admin.dashboard.accountCost')">
                  ¥{{ formatCost(model.account_cost) }}
                </td>
                <td class="py-1.5 text-right text-gray-400 dark:text-gray-500" :data-label="t('admin.dashboard.standard')">
                  ¥{{ formatCost(model.cost) }}
                </td>
              </tr>
              <UserBreakdownSubTable
                v-if="expandedKey === `model-${model.model}`"
                :items="breakdownItems"
                :loading="breakdownLoading"
                :show-account-cost="showAccountCost"
                :label-colspan="fullWidth ? 2 : 1"
              />
            </template>
          </tbody>
        </table>
      </div>
    </div>
    <div v-else-if="activeView === 'model_distribution'" class="h-48"><EmptyState shape="plot" :title="t('admin.dashboard.noDataAvailable')" /></div>

    <div v-else-if="rankingLoading" class="flex h-48 items-center justify-center">
      <LoadingSpinner />
    </div>
    <div
      v-else-if="rankingError"
      class="flex h-48 items-center justify-center text-sm text-gray-500 dark:text-gray-400"
    >
      {{ t('admin.dashboard.failedToLoad') }}
    </div>
    <div v-else-if="rankingDisplayItems.length > 0 && rankingChartData" class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div v-if="!fullWidth" class="h-48 w-48 shrink-0">
        <Doughnut :data="rankingChartData" :options="rankingDoughnutOptions" :aria-label="t('admin.dashboard.spendingRankingTitle')" />
      </div>
      <div class="ag-distribution-body w-full min-w-0 flex-1 overflow-auto" :class="{ 'max-h-48': !fullWidth }">
        <table class="ag-distribution-table w-full text-xs">
          <thead>
            <tr class="text-gray-500 dark:text-gray-400">
              <th class="pb-2 text-left">{{ t('admin.dashboard.spendingRankingUser') }}</th>
              <th v-if="fullWidth" class="pb-2 text-left">{{ t('admin.dashboard.modelShare') }} · {{ t('admin.dashboard.spendingRankingSpend') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingRequests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingTokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingSpend') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(item, index) in rankingDisplayItems"
              :key="item.isOther ? 'others' : `${item.user_id}-${index}`"
              class="border-t border-gray-100 transition-colors dark:border-dark-700"
              :class="item.isOther
                ? 'bg-gray-50/70 dark:bg-dark-700/20'
                : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40'"
              @click="item.isOther ? undefined : emit('ranking-click', item)"
            >
              <td class="py-1.5" :data-label="t('admin.dashboard.spendingRankingUser')">
                <div class="flex min-w-0 items-center gap-2">
                  <SliceKey v-if="!fullWidth" :index="index" />
                  <span class="shrink-0 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    {{ item.isOther ? 'Σ' : `#${index + 1}` }}
                  </span>
                  <span v-if="item.isOther">{{ getRankingRowLabel(item) }}</span>
                  <button v-else type="button" class="ag-distribution-trigger">{{ getRankingRowLabel(item) }}</button>
                </div>
              </td>
              <td v-if="fullWidth" class="ag-share-cell" :data-label="`${t('admin.dashboard.modelShare')} · ${t('admin.dashboard.spendingRankingSpend')}`">
                <ModelShareMeter :share="rankingShare(item)" :index="index" :label="`${getRankingRowLabel(item)}: ${formatShare(rankingShare(item))}`" />
                <span>{{ formatShare(rankingShare(item)) }}</span>
              </td>
              <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.spendingRankingRequests')">
                {{ formatNumber(item.requests) }}
              </td>
              <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.spendingRankingTokens')">
                {{ formatTokens(item.tokens) }}
              </td>
              <td class="py-1.5 text-right text-green-600 dark:text-green-400" :data-label="t('admin.dashboard.spendingRankingSpend')">
                ¥{{ formatCost(item.actual_cost) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <div v-else class="h-48"><EmptyState shape="plot" :title="t('admin.dashboard.noDataAvailable')" /></div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import { cnyCost } from '@/utils/currency'

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { agOtherColor, agSeriesColors, useAgChartPalette } from '@/composables/useAgChartPalette'
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js'
import { Doughnut } from '@/components/charts/runtime'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelShareMeter from './ModelShareMeter.vue'
import SliceKey from './SliceKey.vue'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { ModelStat, UserSpendingRankingItem, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

ChartJS.register(ArcElement, Tooltip, Legend)

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'
type ModelSource = 'requested' | 'upstream' | 'mapping'
type RankingDisplayItem = UserSpendingRankingItem & { isOther?: boolean }
const props = withDefaults(defineProps<{
  modelStats: ModelStat[]
  fullWidth?: boolean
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
  upstreamModelStats: () => [],
  fullWidth: false,
  mappingModelStats: () => [],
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

const toggleBreakdown = async (type: string, id: string) => {
  const key = `${type}-${id}`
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

const enableRankingView = computed(() => props.enableRankingView)
const showAccountCost = computed(() => props.showAccountCost)
const activeView = ref<'model_distribution' | 'spending_ranking'>('model_distribution')

const chartPalette = useAgChartPalette()
const chartColors = computed(() => agSeriesColors(chartPalette.value, 12))

const displayModelStats = computed(() => {
  const sourceStats = props.source === 'upstream'
    ? props.upstreamModelStats
    : props.source === 'mapping'
      ? props.mappingModelStats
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

const rankingChartData = computed(() => {
  if (!props.rankingItems?.length) return null

  const labels = props.rankingItems.map((item, index) => `#${index + 1} ${getRankingUserLabel(item)}`)
  const data = props.rankingItems.map((item) => toFiniteNumber(item.actual_cost))
  const backgroundColor = chartColors.value.slice(0, props.rankingItems.length)

  if (otherRankingItem.value) {
    labels.push(t('admin.dashboard.spendingRankingOther'))
    data.push(otherRankingItem.value.actual_cost)
    backgroundColor.push(agOtherColor(chartPalette.value))
  }

  return {
    labels,
    datasets: [
      {
        data,
        backgroundColor,
        borderWidth: 0
      }
    ]
  }
})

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

const rankingDoughnutOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false
    },
    tooltip: {
      callbacks: {
        label: (context: any) => {
          const value = context.raw as number
          const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0)
          const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0'
          return `${context.label}: ¥${formatCost(value)} (${percentage}%)`
        }
      }
    }
  }
}))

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

const formatCost = (value: number | null | undefined): string => {
  return cnyCost(value)
}
</script>
