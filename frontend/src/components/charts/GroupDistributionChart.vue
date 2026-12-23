<template>
  <div class="card p-4">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
        {{ t('admin.dashboard.groupDistribution') }}
      </h3>
      <div
        v-if="showMetricToggle"
        class="ag-segmented ag-segmented-sm"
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
    </div>
    <div v-if="loading" class="flex h-48 items-center justify-center">
      <LoadingSpinner />
    </div>
    <!-- The model card's layout beside it (owner, 6 December: the donut left "大量视觉空间浪费", and its fifth slice
         onward, in light greys, vanished into white or black): each group's share as a framed bar, two columns across
         the card, then every group in the table at the card's full width, never in a scroll box. Bars take the four
         series colours, then ink with a pattern, so every group reads on paper and on black. -->
    <div v-else-if="layout === 'bars' && displayGroupStats.length > 0" class="ag-model-distribution-compact ag-group-distribution flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div class="ag-distribution-mini shrink-0" data-testid="group-share-bars">
        <div v-for="(group, index) in displayGroupStats" :key="group.group_id">
          <div class="mb-1 flex justify-between gap-2"><span class="break-words">{{ groupName(group) }}</span><span>{{ formatShare(groupShare(group)) }}</span></div>
          <ModelShareMeter :share="groupShare(group)" :index="index" :label="`${groupName(group)}: ${formatShare(groupShare(group))}`" />
        </div>
      </div>
      <div class="w-full min-w-0 flex-1 overflow-auto">
        <table class="ag-distribution-table w-full text-xs">
          <thead>
            <tr class="text-gray-500 dark:text-gray-400">
              <th class="pb-2 text-left">{{ t('admin.dashboard.group') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" class="pb-2 text-right">{{ t('admin.dashboard.accountCost') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="group in displayGroupStats" :key="group.group_id">
              <tr
                class="border-t border-gray-100 transition-colors dark:border-dark-700"
                :class="enableBreakdown && group.group_id > 0 ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @click="enableBreakdown && group.group_id > 0 && toggleBreakdown('group', group.group_id)"
              >
                <td
                  class="max-w-[100px] truncate py-1.5 font-medium"
                  :class="enableBreakdown && group.group_id > 0 ? 'text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300' : 'text-gray-900 dark:text-white'"
                  :data-label="t('admin.dashboard.group')"
                  :title="groupName(group)"
                >
                  <span class="inline-flex items-center gap-1">
                    <Icon v-if="enableBreakdown && group.group_id > 0 && expandedKey === `group-${group.group_id}`" name="chevronDown" size="xs" class="shrink-0" :stroke-width="2" />
                    <Icon v-else-if="enableBreakdown && group.group_id > 0" name="chevronRight" size="xs" class="shrink-0" :stroke-width="2" />
                    {{ groupName(group) }}
                  </span>
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.requests')">
                  {{ formatNumber(group.requests) }}
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400" :data-label="t('admin.dashboard.tokens')">
                  {{ formatTokens(group.total_tokens) }}
                </td>
                <td class="py-1.5 text-right text-green-600 dark:text-green-400" :data-label="t('admin.dashboard.actual')">
                  ¥{{ formatCost(group.actual_cost) }}
                </td>
                <td v-if="showAccountCost" class="py-1.5 text-right text-orange-500 dark:text-orange-400" :data-label="t('admin.dashboard.accountCost')">
                  ¥{{ formatCost(group.account_cost) }}
                </td>
                <td class="py-1.5 text-right text-gray-400 dark:text-gray-500" :data-label="t('admin.dashboard.standard')">
                  ¥{{ formatCost(group.cost) }}
                </td>
              </tr>
              <!-- User breakdown sub-rows -->
              <UserBreakdownSubTable
                v-if="expandedKey === `group-${group.group_id}`"
                :items="breakdownItems"
                :loading="breakdownLoading"
                :show-account-cost="showAccountCost"
              />
            </template>
          </tbody>
        </table>
      </div>
    </div>
    <!-- layout="donut": the account page's side card, where the donut grows to fill the card (UserDashboardCharts). -->
    <div v-else-if="layout === 'donut' && displayGroupStats.length > 0 && chartData" class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div class="h-48 w-48 shrink-0">
        <Doughnut :data="chartData" :options="doughnutOptions" />
      </div>
      <div class="max-h-48 w-full min-w-0 flex-1 overflow-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-gray-500 dark:text-gray-400">
              <th class="pb-2 text-left">{{ t('admin.dashboard.group') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" class="pb-2 text-right">{{ t('admin.dashboard.accountCost') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(group, index) in displayGroupStats" :key="group.group_id">
              <tr
                class="border-t border-gray-100 transition-colors dark:border-dark-700"
                :class="enableBreakdown && group.group_id > 0 ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @click="enableBreakdown && group.group_id > 0 && toggleBreakdown('group', group.group_id)"
              >
                <td
                  class="max-w-[100px] whitespace-normal break-words py-1.5 font-medium"
                  :class="enableBreakdown && group.group_id > 0 ? 'text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300' : 'text-gray-900 dark:text-white'"
                  :title="group.group_name || String(group.group_id)"
                >
                  <span class="inline-flex items-center gap-1">
                    <SliceKey :index="index" />
                    <Icon v-if="enableBreakdown && group.group_id > 0 && expandedKey === `group-${group.group_id}`" name="chevronDown" size="xs" class="shrink-0" :stroke-width="2" />
                    <Icon v-else-if="enableBreakdown && group.group_id > 0" name="chevronRight" size="xs" class="shrink-0" :stroke-width="2" />
                    {{ group.group_name || t('admin.dashboard.noGroup') }}
                  </span>
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400">
                  {{ formatNumber(group.requests) }}
                </td>
                <td class="py-1.5 text-right text-gray-600 dark:text-gray-400">
                  {{ formatTokens(group.total_tokens) }}
                </td>
                <td class="py-1.5 text-right text-green-600 dark:text-green-400">
                  ¥{{ formatCost(group.actual_cost) }}
                </td>
                <td v-if="showAccountCost" class="py-1.5 text-right text-orange-500 dark:text-orange-400">
                  ¥{{ formatCost(group.account_cost) }}
                </td>
                <td class="py-1.5 text-right text-gray-400 dark:text-gray-500">
                  ¥{{ formatCost(group.cost) }}
                </td>
              </tr>
              <!-- User breakdown sub-rows -->
              <UserBreakdownSubTable
                v-if="expandedKey === `group-${group.group_id}`"
                :items="breakdownItems"
                :loading="breakdownLoading"
                :show-account-cost="showAccountCost"
              />
            </template>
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
import { agSeriesColors, useAgChartPalette } from '@/composables/useAgChartPalette'
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js'
import { Doughnut } from '@/components/charts/runtime'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import ModelShareMeter from './ModelShareMeter.vue'
import SliceKey from './SliceKey.vue'
import type { GroupStat, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

ChartJS.register(ArcElement, Tooltip, Legend)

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
  /** 'bars' (default): shares as framed bars over a full-width table, like the model card. 'donut': the account
   *  page's side card, where the donut grows to fill a tall card. */
  layout?: 'bars' | 'donut'
}>(), {
  layout: 'bars',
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
const showAccountCost = computed(() => props.showAccountCost)

const toggleBreakdown = async (type: string, id: number | string) => {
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
      group_id: Number(id),
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const chartPalette = useAgChartPalette()
const chartColors = computed(() => agSeriesColors(chartPalette.value, 12))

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

const chartData = computed(() => {
  if (!props.groupStats?.length) return null

  return {
    labels: displayGroupStats.value.map((g) => g.group_name || String(g.group_id)),
    datasets: [
      {
        data: displayGroupStats.value.map((g) => toFiniteNumber(props.metric === 'actual_cost' ? g.actual_cost : g.total_tokens)),
        backgroundColor: chartColors.value.slice(0, displayGroupStats.value.length),
        borderWidth: 0
      }
    ]
  }
})

const doughnutOptions = computed(() => ({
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
          const formattedValue = props.metric === 'actual_cost'
            ? `¥${formatCost(value)}`
            : formatTokens(value)
          return `${context.label}: ${formattedValue} (${percentage}%)`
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

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const formatCost = (value: number | null | undefined): string => {
  return cnyCost(value)
}
</script>
