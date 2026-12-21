<template>
  <section class="standard-pricing" data-testid="standard-pricing-catalog" :aria-label="t('admin.channels.catalog.title')">
    <div class="standard-pricing-summary">
      <div class="standard-pricing-summary-item">
        <span>{{ t('admin.channels.catalog.models') }}</span>
        <strong>{{ total.toLocaleString() }}</strong>
        <small>{{ t('admin.channels.catalog.referenceOnly') }}</small>
      </div>
      <div class="standard-pricing-summary-item standard-pricing-fx">
        <span>{{ t('admin.channels.catalog.exchangeRate') }}</span>
        <strong v-if="hasExchangeRate">$1 <span aria-hidden="true">=</span> ¥{{ formatAmount(currencyRate!.cnyPerUsd) }}</strong>
        <strong v-else>—</strong>
        <small v-if="hasExchangeRate">{{ currencyRate!.source }} · {{ t('admin.channels.catalog.rateDate') }} {{ currencyRate!.rateDate }}</small>
        <small v-else>{{ t('admin.channels.catalog.exchangeUnavailable') }}</small>
      </div>
      <div class="standard-pricing-summary-item">
        <span>{{ t('admin.channels.catalog.priceBasis') }}</span>
        <strong>{{ t('admin.channels.catalog.beforeMultiplier') }}</strong>
        <small>{{ t('admin.channels.catalog.multiplierHint') }}</small>
      </div>
    </div>

    <div class="standard-pricing-tools">
      <label class="standard-pricing-search">
        <span class="sr-only">{{ t('admin.channels.catalog.search') }}</span>
        <Icon name="search" size="sm" aria-hidden="true" />
        <input v-model="search" type="search" :placeholder="t('admin.channels.catalog.search')" data-testid="standard-pricing-search" />
      </label>
      <label class="standard-pricing-platform">
        <span class="sr-only">{{ t('admin.channels.catalog.platform') }}</span>
        <select v-model="platform" data-testid="standard-pricing-platform">
          <option value="all">{{ t('admin.channels.catalog.allPlatforms') }}</option>
          <option v-for="option in platforms" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>
      </label>
      <button type="button" class="btn btn-secondary standard-pricing-refresh" :disabled="loading" @click="refresh">
        <Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" aria-hidden="true" />
        {{ t('common.refresh') }}
      </button>
    </div>

    <div class="standard-pricing-caption">
      <p>{{ t('admin.channels.catalog.units') }}</p>
      <p v-if="sourceUpdatedAt">{{ locale.startsWith('zh') ? '目录更新于' : 'Catalog updated' }} {{ new Date(sourceUpdatedAt).toLocaleString(locale) }}</p>
      <p v-if="fetchedAt">{{ t('admin.channels.catalog.fetchedAt') }} {{ fetchedAt }}</p>
    </div>

    <div v-if="error" role="alert" class="standard-pricing-message standard-pricing-error">
      <div><strong>{{ t('admin.channels.catalog.loadFailed') }}</strong><p v-if="items.length">{{ t('admin.channels.catalog.showingPrevious') }}</p></div>
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('admin.channels.catalog.retry') }}</button>
    </div>
    <div v-if="loading && !items.length" class="standard-pricing-message" role="status">{{ t('common.loading') }}</div>
    <div v-else-if="!items.length && !error" class="standard-pricing-message">
      <strong>{{ t('admin.channels.catalog.empty') }}</strong>
      <p>{{ t('admin.channels.catalog.emptyHint') }}</p>
    </div>

    <div v-if="items.length" class="standard-pricing-scroll" tabindex="0" role="region" :aria-label="t('admin.channels.catalog.tableLabel')" :aria-busy="loading">
      <table class="standard-pricing-table">
        <thead>
          <tr>
            <th scope="col">{{ t('admin.channels.catalog.model') }}</th>
            <th v-for="column in priceColumns" :key="column.key" scope="col">{{ t(column.label) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="`${item.platform}:${item.model}`" data-testid="standard-pricing-row" :data-model="item.model">
            <th scope="row">
              <span class="standard-pricing-provider">{{ platformDisplayName(item.platform) }}</span>
              <code>{{ item.model }}</code>
              <details v-if="hasExtraPricing(item.pricing)" class="standard-pricing-more">
                <summary>{{ t('admin.channels.catalog.morePricing') }}</summary>
                <dl>
                  <template v-for="field in mediaColumns" :key="field.key">
                    <template v-if="validPrice(item.pricing[field.key])">
                      <dt>{{ t(field.label) }}</dt>
                      <dd>{{ formatPair(item.pricing[field.key]) }}</dd>
                    </template>
                  </template>
                  <template v-for="(value, effort) in item.pricing.reasoning_effort_multipliers" :key="effort">
                    <dt>{{ t('admin.channels.catalog.reasoning') }} {{ effort }}</dt><dd>×{{ value }}</dd>
                  </template>
                  <template v-for="field in priorityColumns" :key="field.key">
                    <template v-if="validPrice(item.pricing[field.key])"><dt>{{ t(field.label) }}</dt><dd>{{ formatPair(item.pricing[field.key]) }}</dd></template>
                  </template>
                  <template v-for="field in multiplierColumns" :key="field.key">
                    <template v-if="validPrice(item.pricing[field.key])"><dt>{{ t(field.label) }}</dt><dd>×{{ item.pricing[field.key] }}</dd></template>
                  </template>
                  <template v-if="item.pricing.long_context_input_threshold != null && item.pricing.long_context_input_threshold > 0">
                    <dt>{{ t('admin.channels.catalog.contextThreshold') }}</dt><dd>{{ item.pricing.long_context_input_threshold_inclusive ? '≥' : '>' }} {{ item.pricing.long_context_input_threshold.toLocaleString() }} Token</dd>
                  </template>
                </dl>
              </details>
            </th>
            <td v-if="item.pricing.billing_mode === 'image'" :colspan="priceColumns.length" class="standard-pricing-image" data-price="image_price">
              <span class="standard-pricing-image-label">{{ t('admin.channels.catalog.perImage') }}</span>
              <span class="standard-pricing-cny" :data-testid="`${item.model}-image_price-cny`">{{ cnyPrice(item.pricing.image_price, 1) }}</span>
              <small class="standard-pricing-usd">{{ usdPrice(item.pricing.image_price, 1) }}</small>
            </td>
            <template v-else>
              <td v-for="column in priceColumns" :key="column.key" :data-price="column.key">
                <span class="standard-pricing-cny" :data-testid="`${item.model}-${column.key}-cny`">{{ cnyPrice(item.pricing[column.key]) }}</span>
                <small class="standard-pricing-usd">{{ usdPrice(item.pricing[column.key]) }}</small>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="items.length" class="standard-pricing-footer">
      <p>{{ t('admin.channels.catalog.defaultHint') }}</p>
      <nav v-if="totalPages > 1" :aria-label="t('admin.channels.catalog.pagination')" class="standard-pricing-pages">
        <button class="btn btn-secondary" type="button" :disabled="page === 1 || loading" @click="changePage(page - 1)">{{ t('pagination.previous') }}</button>
        <span>{{ page }} / {{ totalPages }}</span>
        <button class="btn btn-secondary" type="button" :disabled="page === totalPages || loading" @click="changePage(page + 1)">{{ t('pagination.next') }}</button>
      </nav>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ModelDefaultPricing, StandardPricingCatalogItem } from '@/api/admin/channels'
import { listPlatforms, platformDisplayName } from '@/constants/platformCatalog'
import { currencyRate, loadCurrencyRate } from '@/utils/currency'
import Icon from '@/components/icons/Icon.vue'

const { t, locale } = useI18n()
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
const priceColumns: { key: PriceKey; label: string }[] = [
  { key: 'input_price', label: 'admin.channels.form.inputPrice' },
  { key: 'output_price', label: 'admin.channels.form.outputPrice' },
  { key: 'cache_write_price', label: 'admin.channels.form.cacheWrite5mPrice' },
  { key: 'cache_write_1h_price', label: 'admin.channels.form.cacheWrite1hPrice' },
  { key: 'cache_write_12h_price', label: 'admin.channels.form.cacheWrite12hPrice' },
  { key: 'cache_read_price', label: 'admin.channels.form.cacheReadPrice' }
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
const platforms = computed(() => listPlatforms().filter(item => item.litellm_provider).map(item => ({ id: item.id, label: item.display_name })))
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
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
.standard-pricing { min-width: 0; }
.standard-pricing-summary { display: grid; grid-template-columns: minmax(160px,.7fr) minmax(240px,1.2fr) minmax(200px,1fr); border: 1px solid var(--ag-rule); margin-bottom: 24px; }
.standard-pricing-summary-item { display: flex; flex-direction: column; gap: 6px; padding: 19px 24px; min-width: 0; }
.standard-pricing-summary-item + .standard-pricing-summary-item { border-left: 1px solid var(--ag-rule); }
.standard-pricing-summary-item > span, .standard-pricing-summary-item small { font-size: 12px; line-height: 1.6; }
.standard-pricing-summary-item strong { font-size: 24px; line-height: 1.3; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.standard-pricing-summary-item small:not(#ag), .standard-pricing-caption:not(#ag), .standard-pricing-provider:not(#ag), .standard-pricing-usd:not(#ag), .standard-pricing-footer > p:not(#ag) { color: color-mix(in srgb, var(--ag-ink) 62%, var(--ag-paper)) !important; }
.standard-pricing-tools { display: flex; gap: 12px; align-items: center; }
.standard-pricing-search { display: flex; align-items: center; gap: 10px; flex: 1; border: 1px solid var(--ag-rule); padding: 0 12px; min-height: 39px; min-width: 0; }
.standard-pricing-search input:not(#ag) { flex: 1; min-width: 0; width: 100%; border: 0 !important; background: transparent; padding: 8px 0; outline: none; }
.standard-pricing-search:focus-within { outline: 2px solid var(--ag-zone-connect); outline-offset: 2px; }
.standard-pricing-platform select { min-height: 39px; padding: 8px 12px; max-width: 240px; background: var(--ag-paper); }
.standard-pricing-refresh { display: inline-flex; gap: 8px; align-items: center; }
.standard-pricing-caption { display: flex; justify-content: space-between; gap: 8px; margin: 12px 0; font-size: 12px; line-height: 1.6; }
.standard-pricing-caption p { margin: 0; }
.standard-pricing-message { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 160px; padding: 24px; border: 1px solid var(--ag-rule); text-align: center; }
.standard-pricing-error { flex-direction: row; justify-content: space-between; min-height: auto; margin-bottom: 16px; text-align: left; }
.standard-pricing-error:not(#ag) { border-color: var(--ag-crit) !important; }
.standard-pricing-message p { margin: 4px 0 0; font-size: 13px; }
.standard-pricing-scroll { max-width: 100%; overflow-x: auto; border: 1px solid var(--ag-rule); }
.standard-pricing-scroll:focus-visible { outline: 2px solid var(--ag-zone-connect); outline-offset: 3px; }
.standard-pricing-table { width: 100%; min-width: 1080px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.standard-pricing-table th, .standard-pricing-table td { padding: 15px 12px; border-bottom: 1px solid var(--ag-rule); text-align: right; vertical-align: top; }
.standard-pricing-table thead th { font-size: 12px; font-weight: 500; white-space: nowrap; padding-top: 12px; padding-bottom: 12px; }
.standard-pricing-table tr:last-child th, .standard-pricing-table tr:last-child td { border-bottom: 0; }
.standard-pricing-table th:first-child { text-align: left; width: 240px; min-width: 240px; position: sticky; left: 0; z-index: 1; }
.standard-pricing-table th:first-child:not(#ag) { background: var(--ag-paper) !important; }
.standard-pricing-table tbody th { font-weight: 500; }
.standard-pricing-provider { display: block; font-size: 11px; line-height: 1.5; margin-bottom: 5px; }
.standard-pricing-table code { display: block; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; max-width: 45ch; }
.standard-pricing-cny { display: block; font-size: 14px; white-space: nowrap; }
.standard-pricing-image { text-align: left !important; }
.standard-pricing-image-label { display: block; font-size: 12px; margin-bottom: 6px; }
.standard-pricing-usd { display: block; font-size: 11px; margin-top: 5px; white-space: nowrap; }
.standard-pricing-more { font-size: 11px; margin-top: 8px; font-weight: 400; }
.standard-pricing-more summary { cursor: pointer; }
.standard-pricing-more dl { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; margin-top: 10px; }
.standard-pricing-more dd { margin: 0; }
.standard-pricing-footer { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; padding-top: 16px; }
.standard-pricing-footer > p { font-size: 12px; max-width: 70ch; margin: 0; line-height: 1.6; }
.standard-pricing-pages { display: flex; align-items: center; gap: 12px; font-size: 12px; }
@media (max-width: 800px) { .standard-pricing-summary { grid-template-columns: 1fr 1fr; } .standard-pricing-summary-item:last-child { grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--ag-rule); } .standard-pricing-summary-item { padding: 16px; } .standard-pricing-summary-item strong { font-size: 19px; } .standard-pricing-tools { flex-wrap: wrap; } .standard-pricing-search { flex-basis: 100%; } .standard-pricing-platform { flex: 1; min-width: 0; } .standard-pricing-platform select { width: 100%; max-width: none; } .standard-pricing-caption { flex-direction: column; } .standard-pricing-table th:first-child { width: 200px; min-width: 200px; max-width: 200px; } .standard-pricing-table th:first-child code { max-width: 24ch; } }
@media (max-width: 420px) { .standard-pricing-summary { grid-template-columns: 1fr; } .standard-pricing-summary-item + .standard-pricing-summary-item { border-left: 0; border-top: 1px solid var(--ag-rule); } }
</style>
