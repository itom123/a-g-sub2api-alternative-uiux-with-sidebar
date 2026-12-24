<template>
  <!-- Where the money goes (owner, 5 December: users should see directly which API key spends how much, and be able to
       "twist" their own analysis to manage their balance). One ranked list, split by key, model or group and measured by
       spend, calls or tokens; a figure opens the others behind it. A key opens its details below. The range's total is the
       figure above the list (owner, 6 December: said here again it was "多余"), so the foot only says what that total would
       have cost at the standard price. -->
  <section class="account-explorer account-room" data-testid="spend-explorer" aria-labelledby="account-explorer-title">
    <header class="ag-title-card">
      <div class="ag-title-side">
        <Select
          class="ag-fill"
          :model-value="dimension"
          :options="dimensionOptions"
          :searchable="false"
          :aria-label="t('accountInsights.explorer.dimension')"
          data-testid="explorer-dimension"
          :data-value="dimension"
          @update:model-value="dimension = $event as Dimension"
        />
      </div>
      <h3 id="account-explorer-title">{{ t('accountInsights.explorer.title') }}</h3>
      <div class="ag-title-side">
        <Select
          class="ag-fill"
          :model-value="measure"
          :options="measureOptions"
          :searchable="false"
          :aria-label="t('accountInsights.explorer.measure')"
          data-testid="explorer-measure"
          :data-value="measure"
          @update:model-value="measure = $event as Measure"
        />
      </div>
    </header>
    <div class="account-room-body account-explorer-body">
    <EmptyState v-if="!rows.length" shape="rows" compact :title="loading ? t('accountInsights.common.loading') : t('accountInsights.explorer.empty')" />
    <template v-else>
      <ol class="account-explorer-rows" data-testid="explorer-rows">
        <li v-for="row in rows" :key="row.id" class="account-explorer-row" :data-row="row.id" :data-other="row.other || undefined">
          <button v-if="row.keyId !== undefined" type="button" class="account-explorer-name" :title="row.name" :aria-label="t('accountInsights.explorer.openKey', { name: row.name })" @click="emit('select-key', row.keyId)">
            <span>{{ row.name }}</span><Icon name="chevronRight" size="sm" aria-hidden="true" />
          </button>
          <span v-else class="account-explorer-name" :title="row.name"><span>{{ row.name }}</span></span>
          <span class="account-explorer-bar" role="img" :aria-label="t('accountInsights.explorer.shareLabel', { name: row.name, share: row.shareText })"><i :style="{ width: `${row.share}%` }" /></span>
          <span class="account-explorer-share">{{ row.shareText }}</span>
          <strong class="account-explorer-value"><ExactFigure :lines="row.lines">{{ row.valueText }}</ExactFigure></strong>
        </li>
      </ol>
      <!-- Said only where it differs from what was paid: a rate can also lie above the standard price. -->
      <dl v-if="savedUsd !== null && Math.abs(savedUsd) > 0.0005" class="account-explorer-totals" data-testid="explorer-totals">
        <div><dt>{{ t('accountInsights.explorer.standard') }}</dt><dd>{{ formatUsageMoney(standardUsd) }}</dd></div>
        <div v-if="savedUsd > 0"><dt>{{ t('accountInsights.explorer.saved') }}</dt><dd>{{ formatUsageMoney(savedUsd) }}<small>{{ savedShare }}</small></dd></div>
      </dl>
    </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import ExactFigure from '@/components/admin/usage/ExactFigure.vue'
import type { GroupStat, ModelStat, UsageStatsResponse } from '@/types'
import type { DashboardKeyUsageRow } from './types'
import { formatUsageInteger, formatUsageMoney, formatUsageTokens } from '@/utils/usageDisplay'
import { currencyRate, formatCny } from '@/utils/currency'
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
const dimensionOptions = computed(() => DIMENSIONS.map((value) => ({ value, label: t(`accountInsights.explorer.by.${value}`) })))
const measureOptions = computed(() => MEASURES.map((value) => ({ value, label: t(`accountInsights.explorer.measures.${value}`) })))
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
/** One call can cost less than a cent. */
function perCall(item: Item) {
  const usd = item.cost / item.requests
  const rate = currencyRate.value?.cnyPerUsd
  return rate && usd > 0 && usd * rate < 0.01 ? formatCny(usd, 4) : formatUsageMoney(usd)
}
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
      lines: [
        ...(measure.value === 'cost' ? [] : [{ label: t('accountInsights.explorer.measures.cost'), value: formatUsageMoney(item.cost) }]),
        ...(measure.value === 'requests' ? [] : [{ label: t('accountInsights.explorer.measures.requests'), value: formatUsageInteger(item.requests) }]),
        ...(measure.value === 'tokens' ? [] : [{ label: t('accountInsights.explorer.measures.tokens'), value: formatUsageInteger(item.tokens) }]),
        ...(item.requests > 0 ? [{ label: t('accountInsights.explorer.perCall'), value: perCall(item) }] : []),
        ...(item.standard === null ? [] : [{ label: t('accountInsights.explorer.standard'), value: formatUsageMoney(item.standard) }]),
        ...(saved !== null && saved > 0 ? [{ label: t('accountInsights.explorer.saved'), value: formatUsageMoney(saved) }] : []),
      ],
    }
  })
})

const paidUsd = computed(() => num(props.rangeStats?.total_actual_cost))
const standardUsd = computed(() => (typeof props.rangeStats?.total_cost === 'number' ? props.rangeStats.total_cost : null))
const savedUsd = computed(() => (standardUsd.value === null ? null : standardUsd.value - paidUsd.value))
const savedShare = computed(() => (standardUsd.value && savedUsd.value ? `${percent((savedUsd.value / standardUsd.value) * 100)}%` : ''))
</script>

<style scoped>
/* The rows are equal rooms from wall to wall and share the height of the plot beside them, each at least a list's row high:
   two keys fill the room as nine do. What the total would have cost is the foot, as under the token chart. */
:root body .account-explorer-body:has(> .account-explorer-rows):not(#ag) { padding: 0; }
.account-explorer-rows { flex: 1; grid-auto-rows: minmax(var(--ag-row-list), 1fr); }
.account-explorer-rows > .account-explorer-row { position: relative; align-content: center; padding: var(--ag-space-02) var(--ag-pad-room) var(--ag-space-03); }
/* The shares stand on one line, and so do the figures. */
@container explorer (max-width: 44rem) {
  .account-explorer-rows { grid-template-columns: minmax(0, 1fr) auto auto; column-gap: var(--ag-space-05); }
  .account-explorer-rows > .account-explorer-row { grid-column: 1 / -1; grid-template-columns: subgrid; }
}
/* A key's whole row opens its details; its figure keeps its own hint. */
:root body button.account-explorer-name:not(#ag):not(#ag) { min-height: var(--ag-size-xs); margin-block: calc(var(--ag-space-01) * -1); }
button.account-explorer-name::after { content: ''; position: absolute; inset: 0; }
:root body button.account-explorer-name:focus-visible:not(#ag):not(#ag) { outline: 0 !important; }
button.account-explorer-name:focus-visible::after { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -1); }
.account-explorer-row:has(> button):hover { background: var(--ag-hover); }
.account-explorer-row > .account-explorer-value { position: relative; z-index: 1; }
.account-explorer-value > :deep(.exact-figure) { justify-content: flex-end; }
:root body .account-explorer-totals:not(#ag):not(#ag) { flex: none; align-content: center; min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-05); border-top: 1px solid var(--ag-wall) !important; }
:root body .account-explorer-totals dd:not(#ag):not(#ag) { gap: var(--ag-gap-icon); }
</style>
