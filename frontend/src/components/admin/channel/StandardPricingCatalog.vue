<template>
  <TablePageLayout ref="listPage" class="standard-pricing" :cards="compactCards" data-testid="standard-pricing-catalog" role="region" :aria-label="t('admin.channels.catalog.title')">
    <template v-if="$slots.tabs" #actions><slot name="tabs" /></template>
    <template #filters>
      <RecordToolbar>
        <template #search>
          <div class="relative w-full">
            <Icon name="search" size="md" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              v-model="search"
              type="search"
              class="input pl-10"
              :placeholder="t('admin.channels.catalog.search')"
              :aria-label="t('admin.channels.catalog.search')"
              :data-ag-short-prompt="t('common.search')"
              data-testid="standard-pricing-search"
            />
          </div>
        </template>
        <template #tools>
          <Select v-model="platform" :options="platformOptions" :aria-label="t('admin.channels.catalog.platform')" data-testid="standard-pricing-platform" />
          <button type="button" class="btn btn-secondary" :disabled="loading" :title="refreshTitle" :aria-label="t('common.refresh')" @click="refresh">
            <Icon name="refresh" size="md" :class="{ 'animate-spin': loading }" aria-hidden="true" />
          </button>
        </template>
      </RecordToolbar>
      <!-- What every figure below rests on: the rate, the unit, the catalogue's date. -->
      <div class="ag-rooms standard-pricing-basis" data-stack style="--ag-rooms: 3">
        <p v-if="hasExchangeRate" :title="currencyRate!.source">$1 = ¥{{ formatAmount(currencyRate!.cnyPerUsd) }} · {{ currencyRate!.rateDate }}</p>
        <p v-else role="status">{{ t('admin.channels.catalog.exchangeUnavailable') }}</p>
        <p :title="t('admin.channels.catalog.multiplierHint')">{{ t('admin.channels.catalog.basis') }}</p>
        <p :title="t('admin.channels.catalog.referenceOnly')">{{ sourceUpdatedAt ? t('admin.channels.catalog.updated', { date: new Date(sourceUpdatedAt).toLocaleDateString(locale) }) : '—' }}</p>
      </div>
      <div v-if="error && items.length" role="alert" class="ag-title-card standard-pricing-alert">
        <div class="ag-title-side" />
        <p><strong>{{ t('admin.channels.catalog.loadFailed') }}</strong> {{ t('admin.channels.catalog.showingPrevious') }}</p>
        <div class="ag-title-side"><button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('admin.channels.catalog.retry') }}</button></div>
      </div>
    </template>

    <template #table>
      <DataTable :cards="compactCards" :columns="columns" :data="items" :loading="loading && !items.length" :row-key="(item: StandardPricingCatalogItem) => `${item.platform}:${item.model}`">
        <template #cell-model="{ row }">
          <span class="standard-pricing-model" data-testid="standard-pricing-row" :data-model="row.model">
            <PlatformIcon :platform="row.platform" size="sm" :title="platformDisplayName(row.platform)" aria-hidden="true" />
            <span class="sr-only">{{ platformDisplayName(row.platform) }}</span>
            <span class="standard-pricing-name" :title="row.model">{{ row.model }}</span>
          </span>
        </template>
        <template v-for="column in priceColumns" :key="column.key" #[`cell-${column.key}`]="{ row }">
          <!-- An image is what the model puts out, priced by the piece. -->
          <span v-if="row.pricing.billing_mode === 'image'" class="ag-cell-lines" :data-price="column.key === 'output_price' ? 'image_price' : undefined">
            <template v-if="column.key === 'output_price'">
              <span><span :data-testid="`${row.model}-image_price-cny`">{{ cnyPrice(row.pricing.image_price, 1) }}</span><template v-if="validPrice(row.pricing.image_price) && hasExchangeRate">{{ t('admin.channels.catalog.perImage') }}</template></span>
              <span v-if="validPrice(row.pricing.image_price)">{{ usdPrice(row.pricing.image_price, 1) }}{{ t('admin.channels.catalog.perImage') }}</span>
            </template>
            <span v-else>—</span>
          </span>
          <span v-else class="ag-cell-lines" :data-price="column.key">
            <span :data-testid="`${row.model}-${column.key}-cny`">{{ cnyPrice(row.pricing[column.key]) }}</span>
            <span v-if="validPrice(row.pricing[column.key])">{{ usdPrice(row.pricing[column.key]) }}</span>
          </span>
        </template>
        <template #cell-extra="{ row }">
          <HelpTooltip v-if="hasExtraPricing(row.pricing)" :spaced="false" width-class="w-max max-w-[384px]">
            <template #trigger><span class="standard-pricing-more" :aria-label="`${t('admin.channels.catalog.morePricing')} · ${row.model}`" role="img"><Icon name="more" size="md" aria-hidden="true" /></span></template>
            <dl class="standard-pricing-extra">
              <template v-for="fact in extraPricing(row.pricing)" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></template>
            </dl>
          </HelpTooltip>
        </template>
        <template #empty>
          <div v-if="error" role="alert"><EmptyState :title="t('admin.channels.catalog.loadFailed')" :action-text="t('admin.channels.catalog.retry')" :action-icon="false" @action="refresh" /></div>
          <EmptyState v-else :title="t('admin.channels.catalog.empty')" />
        </template>
      </DataTable>
    </template>

    <template #pagination>
      <Pagination v-if="total > 0" :page="page" :total="total" :page-size="pageSize" :show-page-size-selector="false" @update:page="changePage" />
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ModelDefaultPricing, StandardPricingCatalogItem } from '@/api/admin/channels'
import { listPlatforms, platformDisplayName } from '@/constants/platformCatalog'
import { currencyRate, loadCurrencyRate } from '@/utils/currency'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from '@/components/common/types'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import Pagination from '@/components/common/Pagination.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Select from '@/components/common/Select.vue'
import { useCompactCards } from '@/composables/useCompactCards'

const { t, locale } = useI18n()
// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)
const items = ref<StandardPricingCatalogItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 50
const platform = ref('all')
const search = ref('')
const loading = ref(false)
const error = ref(false)
const fetchedAt = ref('')
const sourceUpdatedAt = ref('')
let request: AbortController | undefined
let debounce: ReturnType<typeof setTimeout> | undefined
let refreshTimer: ReturnType<typeof setInterval> | undefined
let generation = 0
let disposed = false

type PriceKey = 'input_price' | 'output_price' | 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price' | 'cache_read_price'
const priceColumns: { key: PriceKey; label: string; short?: string }[] = [
  { key: 'input_price', label: 'admin.channels.form.inputPrice' },
  { key: 'output_price', label: 'admin.channels.form.outputPrice' },
  { key: 'cache_write_price', label: 'admin.channels.form.cacheWrite5mPrice', short: 'admin.channels.form.cacheWrite5mPriceShort' },
  { key: 'cache_write_1h_price', label: 'admin.channels.form.cacheWrite1hPrice', short: 'admin.channels.form.cacheWrite1hPriceShort' },
  { key: 'cache_write_12h_price', label: 'admin.channels.form.cacheWrite12hPrice', short: 'admin.channels.form.cacheWrite12hPriceShort' },
  { key: 'cache_read_price', label: 'admin.channels.form.cacheReadPrice', short: 'admin.channels.form.cacheReadPriceShort' }
]
const mediaColumns = [
  { key: 'image_input_price' as const, label: 'admin.channels.form.imageInputPrice' },
  { key: 'image_output_price' as const, label: 'admin.channels.form.imageTokenPrice' }
]
const priorityColumns = [
  { key: 'input_price_priority' as const, label: 'admin.channels.catalog.priorityInput' },
  { key: 'output_price_priority' as const, label: 'admin.channels.catalog.priorityOutput' },
  { key: 'cache_write_price_priority' as const, label: 'admin.channels.catalog.priorityCacheWrite' },
  { key: 'cache_read_price_priority' as const, label: 'admin.channels.catalog.priorityCacheRead' },
  { key: 'image_cache_read_price' as const, label: 'admin.channels.catalog.imageCacheRead' }
]
const multiplierColumns = [
  { key: 'fast_multiplier' as const, label: 'admin.channels.catalog.fastMultiplier' },
  { key: 'flex_multiplier' as const, label: 'admin.channels.catalog.flexMultiplier' },
  { key: 'ultrafast_multiplier' as const, label: 'admin.channels.catalog.ultrafastMultiplier' },
  { key: 'long_context_input_multiplier' as const, label: 'admin.channels.catalog.contextInputMultiplier' },
  { key: 'long_context_output_multiplier' as const, label: 'admin.channels.catalog.contextOutputMultiplier' }
]
const platformOptions = computed(() => [
  { value: 'all', label: t('admin.channels.catalog.allPlatforms') },
  ...listPlatforms().filter(item => item.litellm_provider).map(item => ({ value: item.id, label: item.display_name }))
])
const columns = computed<Column[]>(() => [
  { key: 'model', label: t('admin.channels.catalog.model'), mobileRole: 'title' },
  ...priceColumns.map(column => ({ key: column.key, label: t(column.short ?? column.label), fullLabel: t(column.label), mobileRole: 'pair' as const })),
  { key: 'extra', label: t('common.more'), mobileRole: 'corner' }
])
// The catalogue refreshes itself every minute; the button says when it last did.
const refreshTitle = computed(() => fetchedAt.value ? `${t('common.refresh')} · ${t('admin.channels.catalog.fetchedAt')} ${fetchedAt.value}` : t('common.refresh'))
const hasExchangeRate = computed(() => !!currencyRate.value && Number.isFinite(currencyRate.value.cnyPerUsd) && currencyRate.value.cnyPerUsd > 0)

function validPrice(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}
function formatAmount(value: number): string {
  if (value > 0 && value < 0.000001) return value.toExponential(4)
  return new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(value)
}
function usdPrice(value: number | null | undefined, scale = 1_000_000): string {
  return validPrice(value) ? `$${formatAmount(value * scale)}` : '—'
}
function cnyPrice(value: number | null | undefined, scale = 1_000_000): string {
  return validPrice(value) && hasExchangeRate.value ? `¥${formatAmount(value * scale * currencyRate.value!.cnyPerUsd)}` : '—'
}
function formatPair(value: number | null | undefined): string {
  return `${cnyPrice(value)} / ${usdPrice(value)}`
}
function extraPricing(pricing: ModelDefaultPricing): { label: string; value: string }[] {
  const pairs = [...mediaColumns, ...priorityColumns].filter(field => validPrice(pricing[field.key])).map(field => ({ label: t(field.label), value: formatPair(pricing[field.key]) }))
  const efforts = Object.entries(pricing.reasoning_effort_multipliers || {}).map(([effort, value]) => ({ label: `${t('admin.channels.catalog.reasoning')} ${effort}`, value: `×${value}` }))
  const multipliers = multiplierColumns.filter(field => validPrice(pricing[field.key])).map(field => ({ label: t(field.label), value: `×${pricing[field.key]}` }))
  const threshold = pricing.long_context_input_threshold
  return [...pairs, ...efforts, ...multipliers, ...(threshold != null && threshold > 0
    ? [{ label: t('admin.channels.catalog.contextThreshold'), value: `${pricing.long_context_input_threshold_inclusive ? '≥' : '>'} ${threshold.toLocaleString()} Token` }]
    : [])]
}
function hasExtraPricing(pricing: ModelDefaultPricing): boolean {
  return mediaColumns.some(column => validPrice(pricing[column.key]) && pricing[column.key]! > 0) ||
    priorityColumns.some(column => validPrice(pricing[column.key])) ||
    multiplierColumns.some(column => validPrice(pricing[column.key])) ||
    (pricing.long_context_input_threshold != null && pricing.long_context_input_threshold > 0) ||
    Object.keys(pricing.reasoning_effort_multipliers || {}).length > 0
}

async function loadCatalog() {
  request?.abort()
  request = new AbortController()
  const current = ++generation
  loading.value = true
  error.value = false
  try {
    const result = await adminAPI.channels.listStandardPricing({ platform: platform.value, search: search.value.trim(), page: page.value, page_size: pageSize }, { signal: request.signal })
    if (disposed || current !== generation) return
    items.value = result.items
    total.value = result.total
    sourceUpdatedAt.value = result.source_updated_at || ''
    fetchedAt.value = new Date().toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    if (!disposed && current === generation) error.value = true
  } finally {
    if (!disposed && current === generation) loading.value = false
  }
}
async function refresh() {
  await Promise.all([loadCatalog(), loadCurrencyRate()])
}
function changePage(value: number) {
  page.value = value
  void loadCatalog()
}
function visibilityChanged() {
  if (!document.hidden) void refresh()
}
watch(platform, () => { clearTimeout(debounce); page.value = 1; void loadCatalog() })
watch(search, () => {
  clearTimeout(debounce)
  // Invalidate an in-flight search immediately; an older response must not win the debounce window.
  request?.abort()
  generation++
  debounce = setTimeout(() => { page.value = 1; void loadCatalog() }, 300)
})
onMounted(() => {
  void refresh()
  refreshTimer = setInterval(() => { if (!document.hidden && !loading.value) void refresh() }, 60_000)
  document.addEventListener('visibilitychange', visibilityChanged)
})
onUnmounted(() => {
  disposed = true
  request?.abort()
  clearTimeout(debounce)
  clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<style scoped>
/* Three facts in one band: they are read once, so they are captions, not figures. */
:root body .standard-pricing-basis:not(#ag) { border-top: 1px solid var(--ag-rule); }
:root body .standard-pricing-basis > p:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 8px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
:root body .standard-pricing-alert:not(#ag) { border-top: 1px solid var(--ag-rule); }
:root body .standard-pricing-alert > p:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 8px; margin: 0; padding: 8px var(--ag-u); font-size: var(--ag-type-body); text-align: center; color: var(--ag-crit-ink) !important; }
/* The provider is its mark at the left wall; every name starts on one line beside it. */
.standard-pricing-model { display: grid; grid-template-columns: 20px minmax(0, 1fr); align-items: center; gap: 12px; }
:root body .standard-pricing-name:not(#ag) { overflow: hidden; font-size: var(--ag-type-body); font-weight: 600; line-height: 24px; text-overflow: ellipsis; white-space: nowrap; }
/* A model's name is what a row is found by: it gets the room, the seven figures share the rest. */
:root body .standard-pricing :deep(.table-wrapper tr > [data-column='model']):not(#ag):not(#ag) { width: 28%; }
.standard-pricing-more { display: grid; place-items: center; width: 40px; height: 40px; margin-inline-end: -12px; }
:root body .standard-pricing :deep(.table-wrapper tr > [data-column='extra']):not(#ag) { padding-inline-end: calc(var(--ag-u) * 1.5) !important; text-align: right; }
:root body .standard-pricing :deep(.table-wrapper tr > [data-column='extra'] > .flex):not(#ag) { margin-inline: auto 0; }
/* On a phone card the name and its mark have a line of their own, the prices stand in pairs below. */
:root body .standard-pricing :deep(.data-card-roles > [data-mobile-role='title']):not(#ag) { flex-basis: calc(100% - 56px); min-height: 40px; }
:root body .standard-pricing :deep(.data-card .standard-pricing-name):not(#ag) { white-space: normal; overflow-wrap: anywhere; }
/* Six prices stand in two rows of three, on a phone in three pairs. */
@media (min-width: 640px) { :root body .standard-pricing :deep(.data-card-roles > [data-mobile-role='pair']):not(#ag) { flex-basis: calc(33.33% - 16px); } }
/* Beside the open sidebar of a small laptop the band is cut in thirds, so that the platform keeps its words. */
@media (min-width: 1024px) {
  :root body .standard-pricing.mobile-mode :deep(.ag-tool-band):not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  :root body .standard-pricing.mobile-mode :deep(.ag-record-tools):not(#ag) { grid-column: span 2; }
}
.standard-pricing-extra { display: grid; grid-template-columns: auto auto; gap: 4px var(--ag-u); margin: 0; font-variant-numeric: tabular-nums; }
.standard-pricing-extra > dd { margin: 0; text-align: right; }
</style>
