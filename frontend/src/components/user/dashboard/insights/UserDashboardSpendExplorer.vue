<template>
  <!-- Where the money goes (owner, 5 December: users should see directly which API key spends how much, and be able to
       "twist" their own analysis to manage their balance). One ranked list, pivoted by key, model or group and
       measured by spend, calls or tokens. Each row gives its share, cost per call and what the account price saved
       against the standard price. A key opens its details below. Owner, 6 December: the three totals in the head's
       corner read as "多余" and cost a row, so the switches take the head's right side and the totals close the list
       on its foot line, beside the count. -->
  <section class="card account-card account-explorer" data-testid="spend-explorer" aria-labelledby="account-explorer-title">
    <header class="account-section-head">
      <div>
        <h3 id="account-explorer-title" class="account-section-title">{{ t('accountInsights.explorer.title') }}</h3>
        <p class="account-section-meta">{{ t('accountInsights.explorer.subtitle') }}</p>
      </div>
      <div class="account-explorer-controls">
        <div class="ag-segmented" role="group" :aria-label="t('accountInsights.explorer.dimension')" data-testid="explorer-dimension">
          <button v-for="choice in DIMENSIONS" :key="choice" type="button" :aria-pressed="dimension === choice" :data-value="choice" @click="dimension = choice">{{ t(`accountInsights.explorer.by.${choice}`) }}</button>
        </div>
        <div class="ag-segmented" role="group" :aria-label="t('accountInsights.explorer.measure')" data-testid="explorer-measure">
          <button v-for="choice in MEASURES" :key="choice" type="button" :aria-pressed="measure === choice" :data-value="choice" @click="measure = choice">{{ t(`accountInsights.explorer.measures.${choice}`) }}</button>
        </div>
      </div>
    </header>

    <EmptyState v-if="!rows.length" shape="rows" :title="loading ? t('accountInsights.common.loading') : t('accountInsights.explorer.empty')" />
    <template v-else>
      <div class="account-explorer-head" aria-hidden="true">
        <span>{{ t(`accountInsights.explorer.names.${dimension}`) }}</span>
        <span class="account-explorer-head-share">{{ t('accountInsights.explorer.shareOf', { measure: t(`accountInsights.explorer.measures.${measure}`) }) }}</span>
        <span>{{ t(`accountInsights.explorer.measures.${measure}`) }}</span>
        <span>{{ t('accountInsights.explorer.perCall') }}</span>
        <span>{{ t('accountInsights.explorer.savedColumn') }}</span>
      </div>
      <ol class="account-explorer-rows" data-testid="explorer-rows">
        <li v-for="row in rows" :key="row.id" class="account-explorer-row" :data-row="row.id" :data-other="row.other || undefined">
          <button v-if="row.keyId !== undefined" type="button" class="account-explorer-name" :aria-label="t('accountInsights.explorer.openKey', { name: row.name })" @click="emit('select-key', row.keyId)">
            <span>{{ row.name }}</span><Icon name="chevronRight" size="sm" aria-hidden="true" />
          </button>
          <span v-else class="account-explorer-name" :title="row.name"><span>{{ row.name }}</span></span>
          <span class="account-explorer-bar" role="img" :aria-label="t('accountInsights.explorer.shareLabel', { name: row.name, share: row.shareText })"><i :style="{ width: `${row.share}%` }" /></span>
          <span class="account-explorer-share">{{ row.shareText }}</span>
          <strong class="account-explorer-value">{{ row.valueText }}</strong>
          <span class="account-explorer-cell account-explorer-call" :data-label="t('accountInsights.explorer.perCall')">{{ row.perCallText }}</span>
          <span class="account-explorer-cell account-explorer-saved" :data-label="t('accountInsights.explorer.savedColumn')">{{ row.savedText }}</span>
        </li>
      </ol>
      <div class="account-explorer-foot">
        <p>{{ footText }}</p>
        <dl class="account-explorer-totals" data-testid="explorer-totals">
          <div><dt>{{ t('accountInsights.explorer.paid') }}</dt><dd>{{ formatUsageMoney(paidUsd) }}</dd></div>
          <div v-if="standardUsd !== null"><dt>{{ t('accountInsights.explorer.standard') }}</dt><dd>{{ formatUsageMoney(standardUsd) }}</dd></div>
          <div v-if="savedUsd !== null && savedUsd > 0"><dt>{{ t('accountInsights.explorer.saved') }}</dt><dd>{{ formatUsageMoney(savedUsd) }}<small>{{ savedShare }}</small></dd></div>
        </dl>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { GroupStat, ModelStat, UsageStatsResponse } from '@/types'
import type { DashboardKeyUsageRow } from './types'
import { formatUsageInteger, formatUsageMoney, formatUsageTokens } from '@/utils/usageDisplay'
import { getLocale } from '@/i18n'

const props = withDefaults(defineProps<{
  keys?: DashboardKeyUsageRow[]
  models?: ModelStat[]
  groups?: GroupStat[]
  rangeStats?: UsageStatsResponse | null
  loading?: boolean
}>(), { keys: () => [], models: () => [], groups: () => [], rangeStats: null, loading: false })
const emit = defineEmits<{ 'select-key': [apiKeyId: number] }>()
const { t } = useI18n()

type Dimension = 'keys' | 'models' | 'groups'
type Measure = 'cost' | 'requests' | 'tokens'
const DIMENSIONS: Dimension[] = ['keys', 'models', 'groups']
const MEASURES: Measure[] = ['cost', 'requests', 'tokens']
const dimension = ref<Dimension>('keys')
const measure = ref<Measure>('cost')
/** Rows past this fold into one "other" row, so the list stays a ranking and not a ledger. */
const SHOWN = 8

interface Item { id: string; name: string; keyId?: number; cost: number; standard: number | null; requests: number; tokens: number }
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const items = computed<Item[]>(() => {
  if (dimension.value === 'keys') {
    return props.keys.filter((key) => !key.deleted || num(key.selectedRangeCostUsd) > 0).map((key) => ({
      id: `key-${key.apiKeyId}`, name: key.keyName, keyId: key.deleted ? undefined : key.apiKeyId,
      cost: num(key.selectedRangeCostUsd), standard: null, requests: num(key.requests), tokens: num(key.totalTokens),
    }))
  }
  if (dimension.value === 'models') {
    return props.models.map((model) => ({ id: `model-${model.model}`, name: model.model, cost: num(model.actual_cost), standard: num(model.cost), requests: num(model.requests), tokens: num(model.total_tokens) }))
  }
  return props.groups.map((group) => ({ id: `group-${group.group_id}`, name: group.group_name || `#${group.group_id}`, cost: num(group.actual_cost), standard: num(group.cost), requests: num(group.requests), tokens: num(group.total_tokens) }))
})

const measureOf = (item: Item) => (measure.value === 'cost' ? item.cost : measure.value === 'requests' ? item.requests : item.tokens)
const formatMeasure = (value: number) => (measure.value === 'cost' ? formatUsageMoney(value) : measure.value === 'requests' ? formatUsageInteger(value) : formatUsageTokens(value))
const percent = (value: number) => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: value > 0 && value < 1 ? 1 : 0 }).format(value)

const rows = computed(() => {
  const ranked = items.value.filter((item) => measureOf(item) > 0 || item.cost > 0).sort((a, b) => measureOf(b) - measureOf(a))
  const total = ranked.reduce((sum, item) => sum + measureOf(item), 0)
  const shown = ranked.length > SHOWN + 1 ? ranked.slice(0, SHOWN) : ranked
  const rest = ranked.slice(shown.length)
  const list: Array<Item & { other?: boolean }> = [...shown]
  if (rest.length) {
    list.push({
      id: 'other', name: t('accountInsights.explorer.other', { count: rest.length }), other: true,
      cost: rest.reduce((s, i) => s + i.cost, 0), standard: rest.some((i) => i.standard === null) ? null : rest.reduce((s, i) => s + (i.standard ?? 0), 0),
      requests: rest.reduce((s, i) => s + i.requests, 0), tokens: rest.reduce((s, i) => s + i.tokens, 0),
    })
  }
  return list.map((item) => {
    const value = measureOf(item)
    const share = total > 0 ? (value / total) * 100 : 0
    const saved = item.standard !== null ? item.standard - item.cost : null
    return {
      ...item,
      share,
      shareText: `${percent(share)}%`,
      valueText: formatMeasure(value),
      perCallText: item.requests > 0 ? formatUsageMoney(item.cost / item.requests) : '—',
      savedText: saved !== null && saved > 0 ? formatUsageMoney(saved) : '—',
    }
  })
})

const paidUsd = computed(() => num(props.rangeStats?.total_actual_cost))
const standardUsd = computed(() => (typeof props.rangeStats?.total_cost === 'number' ? props.rangeStats.total_cost : null))
const savedUsd = computed(() => (standardUsd.value === null ? null : standardUsd.value - paidUsd.value))
const savedShare = computed(() => (standardUsd.value && savedUsd.value ? `${percent((savedUsd.value / standardUsd.value) * 100)}%` : ''))
const footText = computed(() => {
  const count = items.value.filter((item) => measureOf(item) > 0 || item.cost > 0).length
  return t(`accountInsights.explorer.foot.${dimension.value}`, { count, total: formatMeasure(rows.value.reduce((sum, row) => sum + measureOf(row), 0)) })
})
</script>
