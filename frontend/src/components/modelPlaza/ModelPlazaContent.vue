<template>
  <div class="pricing-workspace" data-testid="pricing-workspace">
    <header class="pricing-page-heading">
      <div><h1>{{ t('modelPlaza.title') }}</h1><p v-if="response">{{ t('catalog.groupCount', filteredGroups.length) }} · {{ t('catalog.modelCount', visibleModelCount) }} · {{ t('catalog.included') }}</p><p v-else>{{ t('catalog.compareGroups') }}</p></div>
      <div class="pricing-page-actions"><RouterLink to="/available-channels" class="btn btn-secondary">{{ t('catalog.groups') }}</RouterLink><button class="btn btn-secondary" :disabled="live.loading" @click="live.refresh(true)">{{ live.loading ? t('catalog.refreshing') : t('catalog.refreshPrices') }}</button></div>
    </header>
    <div v-if="response" class="pricing-context" :aria-label="t('catalog.basis')">
      <PricingCurrencyNote />
      <details v-if="descriptionHtml" class="pricing-site-note"><summary>{{ t('catalog.billing') }}</summary><div class="plaza-description" v-html="descriptionHtml"></div></details>
    </div>
    <PricingVisibilityPanel v-if="authStore.isAdmin" class="pricing-admin-disclosure" @changed="live.refresh(true)" />
    <p v-if="error && response" role="alert" class="pricing-message">{{ t('catalog.refreshError') }}</p>
    <p v-if="!isAuthenticated" class="pricing-anonymous">{{ t('modelPlaza.anonymousHint') }}</p>
    <div v-if="loading" class="pricing-empty" role="status">{{ t('catalog.loadingPrices') }}</div>
    <div v-else-if="error && !response" class="pricing-empty" role="alert">{{ t('modelPlaza.loadFailed') }}<button class="btn btn-secondary" @click="live.refresh(true)">{{ t('catalog.reload') }}</button></div>
    <template v-else>
      <PlazaFilterBar v-if="groupOptions.length" :platforms="platforms" :groups="groupOptions" :rates="rates" :platform="selectedPlatform" :group-id="selectedGroupId" :rate="selectedRate" :search="searchQuery" @update:platform="selectedPlatform = $event" @update:group-id="selectedGroupId = $event" @update:rate="selectedRate = $event" @update:search="searchQuery = $event" />
      <div v-if="filteredGroups.length" class="pricing-view-toolbar">
        <div class="pricing-view-switch" role="group" :aria-label="t('catalog.view')">
          <button type="button" data-testid="pricing-view-compare" :aria-pressed="displayMode === 'compare'" @click="displayMode = 'compare'">{{ t('catalog.compare') }}</button>
          <button type="button" data-testid="pricing-view-table" :aria-pressed="displayMode === 'table'" @click="displayMode = 'table'">{{ t('catalog.table') }}</button>
        </div>
        <span>{{ displayMode === 'compare' ? t('catalog.compareHint') : t('catalog.tableHint') }}</span>
      </div>
      <PriceComparisonExplorer v-if="filteredGroups.length" v-show="displayMode === 'compare'" :groups="filteredGroups" />
      <div v-if="filteredGroups.length && displayMode === 'table'" class="pricing-group-list" data-testid="pricing-detail-tables">
        <nav v-if="filteredGroups.length > 1" :aria-label="t('catalog.jump')" class="pricing-group-nav"><a v-for="group in filteredGroups" :key="group.id" :href="`#plaza-group-${group.id}`">{{ groupDisplayName(group.name, group.platform) }}</a></nav>
        <section v-for="collection in groupCollections" :key="collection.key" class="pricing-collection">
          <h2 v-if="groupCollections.length > 1" class="pricing-collection-title">{{ collection.title }}</h2>
          <PlazaGroupSection v-for="group in collection.groups" :id="`plaza-group-${group.id}`" :key="group.id" :group="group" />
        </section>
      </div>
      <div v-if="!filteredGroups.length" class="pricing-empty">
        <template v-if="authStore.isAdmin && !searchActive">{{ t('modelPlaza.adminEmpty') }}<div class="pricing-page-actions"><RouterLink to="/admin/channels/pricing" class="btn btn-secondary">{{ t('modelPlaza.manageTeamPricing') }}</RouterLink><RouterLink to="/available-channels" class="btn btn-secondary">{{ t('catalog.groups') }}</RouterLink></div></template>
        <template v-else>{{ searchActive ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}</template>
      </div>
    </template>
    <footer class="pricing-footer"><span>{{ t('catalog.units') }}</span><RouterLink to="/available-channels">{{ t('catalog.viewGroups') }}</RouterLink></footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
  /** 后台内嵌形态(AppLayout 内):隐藏页头。 */
  embedded?: boolean
}>()

const { t } = useI18n()
const live = usePricingCatalogStore()
const authStore = useAuthStore()
const isAuthenticated = computed(() => authStore.isAuthenticated)

const displayMode = ref<'compare' | 'table'>('compare')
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

const groupCollections = computed(() => [
  { key: 'standard', title: t('catalog.metered'), groups: filteredGroups.value.filter(g => g.subscription_type !== 'subscription' && !g.is_exclusive) },
  { key: 'subscription', title: t('catalog.subscriptionGroups'), groups: filteredGroups.value.filter(g => g.subscription_type === 'subscription') },
  { key: 'exclusive', title: t('catalog.exclusiveGroups'), groups: filteredGroups.value.filter(g => g.subscription_type !== 'subscription' && g.is_exclusive) },
].filter(collection => collection.groups.length > 0))
const visibleModelCount = computed(() => new Set(filteredGroups.value.flatMap(group => group.models.map(model => `${model.platform}:${model.name}`))).size)
</script>



<style scoped>
.pricing-workspace { display: grid; gap: 12px; min-width: 0; }
.pricing-page-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 9px 19px; }
.pricing-page-heading h1 { font-size: 24px; line-height: 31px; font-weight: 700; letter-spacing: -.025em; }
.pricing-page-heading p { margin-top: 4px; max-width: 65ch; font-size: 12px; line-height: 19px; opacity: .72; }
.pricing-page-actions { display: flex; flex-wrap: wrap; gap: 9px; align-items: center; }
.pricing-page-actions :is(a, button) { min-height: 31px; font-size: 12px; padding: 5px 12px; }
.pricing-context { display: flex; flex-wrap: wrap; align-items: start; gap: 5px 19px; padding-bottom: 9px; border-bottom: 1px solid var(--ag-rule-soft); }
.pricing-site-note { min-width: 0; font-size: 12px; line-height: 19px; }
.pricing-site-note summary { cursor: pointer; font-size: 12px; width: fit-content; }
.plaza-description { max-width: 85ch; margin-top: 9px; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
.plaza-description :deep(p) { margin-bottom: 9px; }
.plaza-description :deep(a) { text-decoration: underline; text-underline-offset: 3px; }
.pricing-anonymous, .pricing-message { font-size: 13px; line-height: 1.6; }
.pricing-group-list, .pricing-collection { display: grid; gap: 12px; }
.pricing-group-nav { display: flex; flex-wrap: wrap; gap: 7px 19px; padding: 0 0 9px; border-bottom: 1px solid var(--ag-rule); font-size: 12px; }
.pricing-group-nav a { text-decoration: underline; text-underline-offset: 5px; }
.pricing-collection-title { font-size: 15px; font-weight: 700; }
.pricing-view-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 7px 15px; }
.pricing-view-toolbar > span { font-size: 12px; line-height: 19px; opacity: .72; }
.pricing-view-switch { display: inline-flex; }
.pricing-view-switch button { border: 1px solid var(--ag-rule); padding: 5px 12px; min-height: 31px; font-size: 12px; }
.pricing-view-switch button + button { border-left: 0; }
.pricing-view-switch button[aria-pressed=true] { color: var(--ag-paper); background: var(--ag-ink); }
.pricing-admin-disclosure :deep(summary) { padding: 7px 12px; font-size: 12px; line-height: 19px; }
.pricing-admin-disclosure :deep(summary small) { font-size: 12px; }
.pricing-admin-disclosure :deep(.price-visibility-provider button) { min-height: 39px; }
.pricing-empty { display: grid; justify-items: center; gap: 19px; padding: 48px 24px; text-align: center; border: 1px solid var(--ag-rule); line-height: 1.7; }
.pricing-footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; font-size: 12px; line-height: 19px; padding-top: 15px; border-top: 1px solid var(--ag-rule); }
.pricing-footer a { text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 640px) {
 .pricing-page-actions { gap: 7px; }
 .pricing-page-actions :is(a, button), .pricing-view-switch button { min-height: 39px; }
 .pricing-page-heading h1 { font-size: 19px; line-height: 24px; }
 .pricing-page-heading { gap: 9px; }
 .pricing-view-toolbar > span { display: none; }
}
</style>
