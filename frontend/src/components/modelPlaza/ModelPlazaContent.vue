<template>
  <!-- What each model costs you: one dial with every price (owner, 25 December 2026: the full price list is part of the
       picture, and the picture is the page). Over it one row to find and to narrow; under it how it is billed. -->
  <div class="pricing-workspace ag-set" data-testid="pricing-workspace" :aria-busy="live.loading">
    <RecordToolbar role="search" :aria-label="t('catalog.filters')">
      <template #search><SearchInput v-model="searchQuery" :placeholder="t('modelPlaza.filters.searchPlaceholder')" /></template>
      <template #tools>
        <Select v-if="loading || groupOptions.length > 2 || selectedGroupId !== 'all'" v-model="selectedGroupId" :options="groupOptions" :disabled="loading" :aria-label="t('catalog.groupFilter')" data-facet="group" />
        <button type="button" class="btn btn-secondary" :title="t('catalog.refreshPrices')" :aria-label="t('catalog.refreshPrices')" :aria-busy="live.loading || undefined" @click="live.refresh(true)"><Icon name="refresh" size="sm" :class="live.loading ? 'animate-spin' : ''" aria-hidden="true" /></button>
      </template>
    </RecordToolbar>
    <p v-if="error && response" role="alert" class="pricing-line"><StatusMark state="warn" />{{ t('catalog.refreshError') }}</p>
    <!-- On its way: the dial's own rings in pale lines, as high as the dial. -->
    <DialWaiting v-if="loading" :label="t('catalog.loadingPrices')" />
    <EmptyState v-else-if="error && !response" role="alert" :title="t('modelPlaza.loadFailed')" retry @retry="live.refresh(true)" />
    <EmptyState v-else-if="!found.length && searchActive" :title="t('modelPlaza.noSearchResult')"><template #action><button type="button" class="btn btn-secondary" @click="clearFilters">{{ t('catalog.clearFilters') }}</button></template></EmptyState>
    <EmptyState v-else-if="!found.length" :title="t('modelPlaza.empty')" :description="authStore.isAdmin ? t('modelPlaza.adminEmpty') : undefined"><template v-if="authStore.isAdmin" #action><RouterLink to="/admin/channels/pricing" class="btn btn-secondary">{{ t('modelPlaza.manageTeamPricing') }}</RouterLink></template></EmptyState>
    <div v-else class="ag-rooms pricing-compare" style="--ag-rooms: 1">
      <PlazaCompass v-model:group="selectedGroupId" v-model:provider="selectedPlatform" :groups="found" />
      <div v-if="chosenNote || chosenFacts.length" class="pricing-group-note"><p v-if="chosenNote">{{ chosenNote }}</p><p v-if="chosenFacts.length">{{ chosenFacts.join(' · ') }}</p></div>
      <PricingCurrencyNote class="pricing-line"><span>{{ t('catalog.unitNote') }}</span><span class="pricing-basis" data-testid="comparison-basis">{{ t('priceCompare.basis') }}</span></PricingCurrencyNote>
    </div>
    <!-- How it is billed, and for the owner whose prices are shown: twins, one open at a time. For a visitor the note about signing in. -->
    <footer v-if="descriptionHtml || !isAuthenticated || authStore.isAdmin" class="ag-part pricing-foot">
      <p v-if="!isAuthenticated" class="pricing-line pricing-anonymous ag-frameless">{{ t('modelPlaza.anonymousHint') }}</p>
      <div v-if="descriptionHtml || authStore.isAdmin" class="ag-floor">
        <button v-if="authStore.isAdmin" type="button" class="btn btn-secondary" :aria-expanded="unfolded === 'visibility'" :aria-controls="`${uid}-visibility`" data-testid="show-visibility" @click="unfold('visibility')">{{ copy.visibility }}</button>
        <button v-if="descriptionHtml" type="button" class="btn btn-secondary" :aria-expanded="unfolded === 'billing'" :aria-controls="`${uid}-billing`" @click="unfold('billing')">{{ t('catalog.billing') }}</button>
      </div>
      <PricingVisibilityPanel v-if="unfolded === 'visibility'" :id="`${uid}-visibility`" @changed="live.refresh(true)" />
      <div v-if="descriptionHtml" v-show="unfolded === 'billing'" :id="`${uid}-billing`" class="plaza-description" v-html="descriptionHtml" />
    </footer>
  </div>
</template>

<script setup lang="ts">
import '@/features/model-instruments/instruments.css'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { computed, ref, useId } from 'vue'
import { platformLabel } from '@/utils/platformColors'
import { useRoute } from 'vue-router'
import { usePricingCatalogStore } from '@/stores/pricingCatalog'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import PricingCurrencyNote from './PricingCurrencyNote.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import DialWaiting from '@/features/model-instruments/parts/DialWaiting.vue'
import PlazaCompass from '@/features/model-instruments/views/PlazaCompass.vue'
import { groupNote, groupTitle, useGroupFacts } from '@/features/model-instruments/groups'
import { useCopy } from '@/features/model-instruments/messages'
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
const copy = useCopy()
const unfolded = ref<'billing' | 'visibility' | null>(null)
const unfold = (part: 'billing' | 'visibility') => { unfolded.value = unfolded.value === part ? null : part }
const route = useRoute()
const selectedPlatform = ref<string>('all')
const selectedGroupId = ref<number | 'all'>(Number(route.query.group) || 'all')
const searchQuery = ref(typeof route.query.model === 'string' ? route.query.model : '')
const searchActive = computed(() => searchQuery.value.trim() !== '' || selectedPlatform.value !== 'all' || selectedGroupId.value !== 'all')

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  // The page has its title: what the owner wrote begins one step lower.
  return DOMPurify.sanitize(marked.parse(md) as string).replace(/<(\/?)h1\b/g, '<$1h2')
})

/** 生效倍率 = 用户专属倍率 ?? 分组默认倍率。 */
const effectiveRate = (group: ModelPlazaGroup) => group.user_rate_multiplier ?? group.rate_multiplier
const providersOf = (group: ModelPlazaGroup) => new Set(group.models.map(model => model.platform || group.platform))
const allGroups = computed(() => (props.response?.groups ?? []).map(group => ({ ...group, models: group.models.filter(model => model.name !== '__other__') })))
const groupOptions = computed(() => [{ value: 'all' as number | 'all', label: t('catalog.allGroups') }, ...allGroups.value.filter(group => group.models.length || group.id === selectedGroupId.value).sort((a, b) => effectiveRate(a) - effectiveRate(b) || a.name.localeCompare(b.name)).map(group => ({
  value: group.id as number | 'all', label: `${groupTitle(group.name, group.platform)} ${effectiveRate(group)}×`, disabled: selectedPlatform.value !== 'all' && !providersOf(group).has(selectedPlatform.value),
}))])
/** What the search finds, by model or by provider; the dial narrows it to the group and the provider and still knows every
 *  other offer. The providers are chosen on the dial itself, by their names. */
const found = computed(() => {
  const text = searchQuery.value.trim().toLowerCase()
  const groups = allGroups.value.map(group => ({ ...group, models: group.models.filter(model => !text || `${model.name} ${model.served_model ?? ''} ${platformLabel(model.platform || group.platform)}`.toLowerCase().includes(text)) })).filter(group => group.models.length)
  return groups.some(group => (selectedGroupId.value === 'all' || group.id === selectedGroupId.value) && (selectedPlatform.value === 'all' || providersOf(group).has(selectedPlatform.value))) ? groups : []
})
const chosenGroup = computed(() => allGroups.value.find(group => group.id === selectedGroupId.value))
const chosenNote = computed(() => groupNote(chosenGroup.value?.description))
const factsOf = useGroupFacts()
const chosenFacts = computed(() => chosenGroup.value ? factsOf(chosenGroup.value) : [])
function clearFilters() { searchQuery.value = ''; selectedPlatform.value = 'all'; selectedGroupId.value = 'all' }
</script>

<style scoped>
:root body .pricing-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-05) var(--ag-space-06); text-align: center; text-wrap: balance; }
:root body p.pricing-line:not(#ag) { gap: var(--ag-space-04); padding-block: var(--ag-space-04); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
/* What a chosen group is for and what it allows, in a measure on the axis. */
:root body .pricing-group-note:not(#ag) { padding: var(--ag-space-05) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; white-space: pre-line; }
:root body .pricing-group-note > p:not(#ag) { max-width: var(--ag-measure); margin: 0 auto; text-wrap: balance; }
:root body .pricing-group-note > p + p:not(#ag) { margin-top: var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body p.pricing-anonymous:not(#ag) { min-height: 0; margin: 0; padding: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
:root body .plaza-description:not(#ag) { padding: var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); overflow-wrap: anywhere; }
/* What the owner wrote reads in a measure on the axis. */
.plaza-description :deep(> *) { max-width: var(--ag-measure); margin-inline: auto; }
.plaza-description :deep(:is(p, ul, ol):not(:last-child)) { margin-bottom: var(--ag-space-03); }
.plaza-description :deep(a) { text-decoration: underline; text-underline-offset: 4px; }
.plaza-description :deep(> p:only-child) { text-align: center; }
@media (max-width: 767px) {
  /* A sentence of two lines keeps its mark at its first word. */
  :root body p.pricing-line[role='alert']:not(#ag) { display: block; }
  .pricing-line > .status-mark { margin-inline-end: var(--ag-gap-icon); }
  /* The unit, which prices, the rate: a line for each. */
  :root body .pricing-basis:not(#ag) { display: block; }
  :root body .pricing-basis:not(#ag)::before { content: none; }
}
</style>
