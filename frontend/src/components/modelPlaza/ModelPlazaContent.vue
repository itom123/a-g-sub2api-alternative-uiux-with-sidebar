<template>
  <div class="ag-page pricing-workspace" data-testid="pricing-workspace">
    <header class="pricing-page-heading">
      <div><h1>{{ t('modelPlaza.title') }}</h1><p>按分组选择模型，直接查看本人适用的价格。</p></div>
      <div class="pricing-page-actions"><RouterLink to="/available-channels" class="btn btn-secondary">模型与分组</RouterLink><button class="btn btn-secondary" :disabled="live.loading" @click="live.refresh(true)">{{ live.loading ? '更新中…' : '刷新价格' }}</button></div>
    </header>
    <PricingVisibilityPanel v-if="authStore.isAdmin" @changed="live.refresh(true)" />
    <nav v-if="platforms.length" class="pricing-provider-nav" aria-label="按供应商浏览"><button type="button" :aria-pressed="selectedPlatform === 'all'" @click="selectedPlatform = 'all'">全部供应商</button><button v-for="provider in platforms" :key="provider" type="button" :aria-pressed="selectedPlatform === provider" @click="selectedPlatform = provider">{{ platformLabel(provider) }}</button></nav>
    <div v-if="response" class="pricing-overview" aria-label="当前价目概览">
      <div><span>当前分组</span><strong>{{ filteredGroups.length }}</strong></div>
      <div><span>目录模型</span><strong>{{ visibleModelCount }}</strong></div>
      <div class="pricing-overview-basis"><strong>实付价格</strong><span>已计入适用倍率，无需再次相乘</span><PricingCurrencyNote /></div>
    </div>
    <p v-if="error && response" role="alert" class="pricing-message">目录更新失败，正在显示上次成功的数据。请刷新重试。</p>
    <details v-if="descriptionHtml" class="pricing-site-note"><summary>站点计费说明</summary><div class="plaza-description" v-html="descriptionHtml"></div></details>
    <p v-if="!isAuthenticated" class="pricing-anonymous">{{ t('modelPlaza.anonymousHint') }}</p>
    <div v-if="loading" class="pricing-empty" role="status">正在获取模型与价格…</div>
    <div v-else-if="error && !response" class="pricing-empty" role="alert">{{ t('modelPlaza.loadFailed') }}<button class="btn btn-secondary" @click="live.refresh(true)">重新加载</button></div>
    <template v-else>
      <details v-if="groupOptions.length" class="pricing-filter-disclosure" :open="filtersExpanded" @toggle="filtersExpanded = ($event.target as HTMLDetailsElement).open"><summary>筛选模型与分组</summary>
    <PlazaFilterBar :platforms="platforms" :groups="groupOptions" :rates="rates" :platform="selectedPlatform" :group-id="selectedGroupId" :rate="selectedRate" :search="searchQuery" @update:platform="selectedPlatform = $event" @update:group-id="selectedGroupId = $event" @update:rate="selectedRate = $event" @update:search="searchQuery = $event" />
    </details>
      <div v-if="filteredGroups.length" class="pricing-group-list">
        <nav v-if="filteredGroups.length > 1" aria-label="跳转到分组" class="pricing-group-nav"><a v-for="group in filteredGroups" :key="group.id" :href="`#plaza-group-${group.id}`">{{ groupDisplayName(group.name, group.platform) }}</a></nav>
        <section v-for="collection in groupCollections" :key="collection.key" class="pricing-collection">
          <h2 v-if="groupCollections.length > 1" class="pricing-collection-title">{{ collection.title }}</h2>
          <PlazaGroupSection v-for="group in collection.groups" :id="`plaza-group-${group.id}`" :key="group.id" :group="group" />
        </section>
      </div>
      <div v-else class="pricing-empty">
        <template v-if="authStore.isAdmin && !searchActive">{{ t('modelPlaza.adminEmpty') }}<div class="pricing-page-actions"><RouterLink to="/admin/channels/pricing" class="btn btn-secondary">{{ t('modelPlaza.manageTeamPricing') }}</RouterLink><RouterLink to="/available-channels" class="btn btn-secondary">模型与分组</RouterLink></div></template>
        <template v-else>{{ searchActive ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}</template>
      </div>
    </template>
    <footer class="pricing-footer"><span>文字模型：人民币／百万 Token；其他模型按表中单位计价。</span><RouterLink to="/available-channels">查看模型与分组</RouterLink></footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { useRoute } from 'vue-router'
import { usePricingCatalogStore } from '@/stores/pricingCatalog'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import PricingCurrencyNote from './PricingCurrencyNote.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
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

const filtersExpanded = ref(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches)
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
  { key: 'standard', title: '按量使用', groups: filteredGroups.value.filter(g => g.subscription_type !== 'subscription' && !g.is_exclusive) },
  { key: 'subscription', title: '订阅分组', groups: filteredGroups.value.filter(g => g.subscription_type === 'subscription') },
  { key: 'exclusive', title: '专属分组', groups: filteredGroups.value.filter(g => g.subscription_type !== 'subscription' && g.is_exclusive) },
].filter(collection => collection.groups.length > 0))
const visibleModelCount = computed(() => new Set(filteredGroups.value.flatMap(group => group.models.map(model => `${model.platform}:${model.name}`))).size)
</script>



<style scoped>
.pricing-filter-disclosure > summary { cursor: pointer; font-size: 13px; font-weight: 600; padding: 12px 0; width: fit-content; }
.pricing-filter-disclosure[open] > summary { margin-bottom: 7px; }
.pricing-workspace { display: grid; gap: 24px; }
.pricing-provider-nav { display: flex; flex-wrap: wrap; gap: 7px; }
.pricing-provider-nav button { padding: 7px 12px; border: 1px solid var(--ag-rule); font-size: 12px; line-height: 19px; }
.pricing-provider-nav button[aria-pressed=true] { background: var(--ag-ink); color: var(--ag-paper); }
.pricing-page-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 19px; }
.pricing-page-heading h1 { font-size: var(--ag-type-figure, 31px); line-height: 1.25; font-weight: 700; letter-spacing: -.025em; }
.pricing-page-heading p { margin-top: 9px; max-width: 65ch; line-height: 1.6; opacity: .72; }
.pricing-page-actions { display: flex; flex-wrap: wrap; gap: 9px; align-items: center; }
.pricing-overview { display: grid; grid-template-columns: minmax(100px, .6fr) minmax(100px, .6fr) minmax(0, 2fr); border: 1px solid var(--ag-rule); }
.pricing-overview > div { display: grid; align-content: start; gap: 7px; padding: 19px 24px; }
.pricing-overview > div + div { border-left: 1px solid color-mix(in srgb, var(--ag-ink) 18%, transparent); }
.pricing-overview > div > span { font-size: 12px; line-height: 19px; opacity: .72; }
.pricing-overview > div > strong { font-size: 31px; line-height: 39px; font-variant-numeric: tabular-nums; }
.pricing-overview .pricing-overview-basis > strong { font-size: 19px; line-height: 24px; }
.pricing-site-note { border-bottom: 1px solid color-mix(in srgb, var(--ag-ink) 18%, transparent); padding-bottom: 15px; }
.pricing-site-note summary { cursor: pointer; font-size: 12px; width: fit-content; }
.plaza-description { max-width: 85ch; margin-top: 15px; font-size: 13px; line-height: 1.8; overflow-wrap: anywhere; }
.plaza-description :deep(p) { margin-bottom: 9px; }
.plaza-description :deep(a) { text-decoration: underline; text-underline-offset: 3px; }
.pricing-anonymous, .pricing-message { font-size: 13px; line-height: 1.6; }
.pricing-group-list, .pricing-collection { display: grid; gap: 24px; }
.pricing-group-nav { display: flex; flex-wrap: wrap; gap: 9px 24px; padding: 0 0 15px; border-bottom: 1px solid var(--ag-rule); font-size: 13px; }
.pricing-group-nav a { text-decoration: underline; text-underline-offset: 5px; }
.pricing-collection-title { font-size: 19px; font-weight: 700; }
.pricing-empty { display: grid; justify-items: center; gap: 19px; padding: 48px 24px; text-align: center; border: 1px solid var(--ag-rule); line-height: 1.7; }
.pricing-footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; font-size: 12px; line-height: 19px; padding-top: 15px; border-top: 1px solid var(--ag-rule); }
.pricing-footer a { text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 640px) {
 .pricing-workspace { gap: 15px; }
 .pricing-overview { display: block; }
 .pricing-overview > div:not(.pricing-overview-basis) { display: none; }
 .pricing-overview .pricing-overview-basis { border: 0; padding: 12px 15px; gap: 5px; }
 .pricing-overview .pricing-overview-basis > strong { font-size: 15px; line-height: 19px; }
 .pricing-page-actions { width: 100%; }
 .pricing-page-heading h1 { font-size: 24px; }
 .pricing-page-heading p { display: none; }
 .pricing-page-heading { gap: 12px; }
}
</style>
