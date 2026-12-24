<template>
  <!-- What each model costs you. Find and narrow, then one of two views of the same prices: side by side, or every detail
       by group. What a price is per is said once, above both. -->
  <div class="pricing-workspace ag-set" data-testid="pricing-workspace" :aria-busy="live.loading">
    <PlazaFilterBar :platforms="platforms" :groups="groupOptions" :rates="rates" :platform="selectedPlatform" :group-id="selectedGroupId" :rate="selectedRate" :search="searchQuery" @update:platform="selectedPlatform = $event" @update:group-id="selectedGroupId = $event" @update:rate="selectedRate = $event" @update:search="searchQuery = $event">
      <template #tools>
        <RouterLink to="/available-channels" class="btn btn-secondary">{{ t('catalog.groups') }}</RouterLink>
        <button type="button" class="btn btn-secondary" :title="t('catalog.refreshPrices')" :aria-label="t('catalog.refreshPrices')" :aria-busy="live.loading || undefined" @click="live.refresh(true)"><Icon name="refresh" size="sm" :class="live.loading ? 'animate-spin' : ''" aria-hidden="true" /></button>
      </template>
    </PlazaFilterBar>
    <PricingVisibilityPanel v-if="authStore.isAdmin" @changed="live.refresh(true)" />
    <p v-if="error && response" role="alert" class="pricing-line">{{ t('catalog.refreshError') }}</p>
    <div v-if="loading" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('catalog.loadingPrices') }}</span></div>
    <EmptyState v-else-if="error && !response" role="alert" :title="t('modelPlaza.loadFailed')"><template #action><button type="button" class="btn btn-secondary" @click="live.refresh(true)">{{ t('catalog.reload') }}</button></template></EmptyState>
    <EmptyState v-else-if="!filteredGroups.length && searchActive" :title="t('modelPlaza.noSearchResult')"><template #action><button type="button" class="btn btn-secondary" @click="clearFilters">{{ t('catalog.clearFilters') }}</button></template></EmptyState>
    <EmptyState v-else-if="!filteredGroups.length" :title="t('modelPlaza.empty')" :description="authStore.isAdmin ? t('modelPlaza.adminEmpty') : undefined"><template v-if="authStore.isAdmin" #action><RouterLink to="/admin/channels/pricing" class="btn btn-secondary">{{ t('modelPlaza.manageTeamPricing') }}</RouterLink></template></EmptyState>
    <template v-else>
      <ViewTabs v-model="displayMode" :tabs="views" :label="t('catalog.view')" :id-base="uid" />
      <!-- What the figures below are: their unit, and which of a model's prices. The comparison shows one tier of standard hours,
           the table all of them. Without a rate the comparison says its unit itself. -->
      <PricingCurrencyNote v-if="currencyRate || displayMode === 'table'" class="pricing-line"><span>{{ t('catalog.unitNote') }}</span><span v-if="displayMode === 'compare'" class="pricing-basis" data-testid="comparison-basis">{{ t('priceCompare.basis') }}</span><span v-else class="pricing-basis">{{ t('catalog.included') }}</span></PricingCurrencyNote>
      <PriceComparisonExplorer v-show="displayMode === 'compare'" :id="`${uid}-panel-compare`" role="tabpanel" :aria-labelledby="`${uid}-tab-compare`" :groups="filteredGroups" />
      <div v-if="displayMode === 'table'" :id="`${uid}-panel-table`" class="ag-sections pricing-group-list" role="tabpanel" :aria-labelledby="`${uid}-tab-table`" data-testid="pricing-detail-tables">
        <nav v-if="filteredGroups.length > 1" :aria-label="t('catalog.jump')" class="pricing-group-nav"><a v-for="group in listedGroups" :key="group.id" :href="`#plaza-group-${group.id}`">{{ groupDisplayName(group.name, group.platform) }}</a></nav>
        <PlazaGroupSection v-for="group in listedGroups" :id="`plaza-group-${group.id}`" :key="group.id" :group="group" />
      </div>
    </template>
    <p v-if="!isAuthenticated" class="pricing-line pricing-anonymous">{{ t('modelPlaza.anonymousHint') }}</p>
    <footer v-if="descriptionHtml || visibleModelCount" class="ag-title-card pricing-foot">
      <div v-if="descriptionHtml" class="ag-title-side"><button type="button" class="btn btn-secondary" :aria-expanded="explained" :aria-controls="`${uid}-billing`" @click="explained = !explained">{{ t('catalog.billing') }}</button></div>
      <template v-if="visibleModelCount">
        <div class="pricing-count">{{ t('catalog.modelCount', visibleModelCount) }} · {{ t('catalog.groupCount', filteredGroups.length) }}</div>
        <div v-if="descriptionHtml" class="ag-title-side" />
      </template>
    </footer>
    <div v-if="descriptionHtml" v-show="explained" :id="`${uid}-billing`" class="plaza-description" v-html="descriptionHtml" />
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { computed, ref, useId, watch } from 'vue'
import { currencyRate } from '@/utils/currency'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { useRoute } from 'vue-router'
import { usePricingCatalogStore } from '@/stores/pricingCatalog'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import PricingCurrencyNote from './PricingCurrencyNote.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import PriceComparisonExplorer from '@/features/pricing-comparison/PriceComparisonExplorer.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaGroupSection from './PlazaGroupSection.vue'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  response: ModelPlazaResponse | null
  loading: boolean
  error?: boolean
  /** 后台内嵌形态(AppLayout 内);页名由各自的页头给出。 */
  embedded?: boolean
}>()

const { t } = useI18n()
const live = usePricingCatalogStore()
const authStore = useAuthStore()
const isAuthenticated = computed(() => authStore.isAuthenticated)

const uid = useId()
const explained = ref(false)
const displayMode = ref<'compare' | 'table'>('compare')
const views = computed(() => [{ value: 'compare' as const, label: t('catalog.compare'), testid: 'pricing-view-compare' }, { value: 'table' as const, label: t('catalog.table'), testid: 'pricing-view-table' }])
const selectedPlatform = ref<string>('all')
const route = useRoute()
const selectedGroupId = ref<number | 'all'>(Number(route.query.group) || 'all')
const selectedRate = ref<number | 'all'>('all')
const searchQuery = ref('')

const searchActive = computed(() => searchQuery.value.trim() !== '' || selectedPlatform.value !== 'all' || selectedGroupId.value !== 'all' || selectedRate.value !== 'all')

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  return DOMPurify.sanitize(marked.parse(md) as string)
})

/** 生效倍率 = 用户专属倍率 ?? 分组默认倍率。 */
function effectiveRate(g: ModelPlazaGroup): number {
  return g.user_rate_multiplier ?? g.rate_multiplier
}

const platforms = computed(() =>
  [...new Set((props.response?.groups ?? []).flatMap(group => group.models.length ? group.models.map(model => model.platform || group.platform) : [group.platform]).filter(Boolean))].sort()
)

const groupOptions = computed(() =>
  (props.response?.groups ?? []).map((g) => ({
    id: g.id,
    name: groupDisplayName(g.name, g.platform),
    platform: g.platform,
    platforms: [...new Set(g.models.map(model => model.platform || g.platform))],
    rate: effectiveRate(g)
  }))
)

/** 全量生效倍率;当前组合下不可用的项由 FilterBar 置灰而非隐藏。 */
const rates = computed(() =>
  [...new Set((props.response?.groups ?? []).map(effectiveRate))].sort((a, b) => a - b)
)

/** 数据刷新后选中的倍率可能不复存在,重置为全部。 */
watch(rates, (list) => {
  if (selectedRate.value !== 'all' && !list.includes(selectedRate.value)) {
    selectedRate.value = 'all'
  }
})

function taskOrder(g: ModelPlazaGroup) {
  const index = ['通用', '编程', '推理'].indexOf(groupDisplayName(g.name, g.platform))
  return index < 0 ? 3 : index
}

const filteredGroups = computed(() => {
  let groups = (props.response?.groups ?? []).map(g => ({ ...g, models: g.models.filter(m => m.name !== '__other__') }))
  if (selectedPlatform.value !== 'all') {
    groups = groups.map(group => ({ ...group, models: group.models.filter(model => (model.platform || group.platform) === selectedPlatform.value) })).filter(group => group.models.length > 0)
  }
  if (selectedGroupId.value !== 'all') {
    groups = groups.filter((g) => g.id === selectedGroupId.value)
  }
  if (selectedRate.value !== 'all') {
    groups = groups.filter((g) => effectiveRate(g) === selectedRate.value)
  }
  // 模型名搜索:分组内只留命中的模型,整组无命中则隐藏该分组。
  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    groups = groups
      .map((g) => ({ ...g, models: g.models.filter((m) => m.name.toLowerCase().includes(q)) }))
      .filter((g) => g.models.length > 0)
  }
  // 专属倍率会改变生效值,不能只依赖后端按默认倍率的排序。
  return [...groups].sort(
    (a, b) => effectiveRate(a) - effectiveRate(b) || taskOrder(a) - taskOrder(b) || a.name.localeCompare(b.name)
  )
})

/** Pay as you go first, then subscriptions, then exclusive groups; each section says which it is. */
const listedGroups = computed(() => {
  const kind = (group: ModelPlazaGroup) => group.subscription_type === 'subscription' ? 1 : group.is_exclusive ? 2 : 0
  return [...filteredGroups.value].sort((a, b) => kind(a) - kind(b))
})
function clearFilters() { searchQuery.value = ''; selectedPlatform.value = 'all'; selectedGroupId.value = 'all'; selectedRate.value = 'all' }
const visibleModelCount = computed(() => new Set(filteredGroups.value.flatMap(group => group.models.map(model => `${model.platform}:${model.name}`))).size)
</script>

<style scoped>
:root body .pricing-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 8px 24px; text-align: center; text-wrap: balance; }
:root body p.pricing-line:not(#ag) { font-size: var(--ag-type-body); line-height: 24px; }
/* The way to each group, like a line of credits. */
.pricing-group-nav { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 32px; min-height: var(--ag-band); padding: 8px 24px; }
:root body .pricing-group-nav > a:not(#ag) { font-size: var(--ag-type-caption); font-weight: 600; line-height: 32px; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 32%, transparent); text-underline-offset: 4px; }
:root body .pricing-group-nav > a:hover:not(#ag) { text-decoration-color: currentColor; }
.pricing-foot > :only-child { grid-column: 1 / -1; }
.pricing-count { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); line-height: 20px; font-variant-numeric: tabular-nums; }
:root body .pricing-foot .ag-title-side > .btn:is(:hover, :focus-visible):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
:root body .plaza-description:not(#ag) { padding: 24px max(24px, calc((100% - 72ch) / 2)); font-size: var(--ag-type-body); line-height: 24px; overflow-wrap: anywhere; }
.plaza-description :deep(:is(p, ul, ol):not(:last-child)) { margin-bottom: 8px; }
.plaza-description :deep(a) { text-decoration: underline; text-underline-offset: 4px; }
.plaza-description :deep(> p:only-child) { text-align: center; }
@media (max-width: 767px) {
  .pricing-foot > .pricing-count { grid-row: 1; grid-column: 1 / -1; min-height: var(--ag-band); }
  /* The unit, which prices, the rate: a line for each, in both views. */
  :root body .pricing-basis:not(#ag) { display: block; }
  :root body .pricing-basis:not(#ag)::before { content: none; }
}
</style>
