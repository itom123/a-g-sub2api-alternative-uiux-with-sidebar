<template>
  <AppLayout>
    <div class="models-groups-workspace" data-testid="models-groups-page">
      <header class="models-groups-heading">
        <div><h1>{{ t('availableChannels.title') }}</h1><p>{{ auth.isAdmin ? t('catalog.adminSummary') : t('catalog.userSummary') }}</p></div>
        <div class="models-groups-actions"><RouterLink to="/model-plaza" class="btn btn-primary">{{ t('catalog.prices') }}</RouterLink><RouterLink v-if="auth.isAdmin" to="/admin/channels/pricing" class="btn btn-secondary">{{ t('catalog.manage') }}</RouterLink><button class="btn btn-secondary" :disabled="isRefreshing" @click="refresh">{{ isRefreshing ? t('catalog.refreshing') : t('catalog.refresh') }}</button></div>
      </header>
      <PricingVisibilityPanel v-if="auth.isAdmin" class="models-groups-admin-disclosure" @changed="live.refresh(true)" />
      <div class="models-groups-summary">
        <div><strong>{{ t('catalog.groupRule') }}</strong><p>{{ t('catalog.groupHint') }}</p></div>
        <PricingCurrencyNote />
      </div>
      <label class="models-groups-search"><span>{{ t('catalog.search') }}</span><input v-model="searchQuery" type="search" class="input" :placeholder="t('catalog.searchHint')" /></label>
      <ConfiguredChannels v-if="auth.isAdmin" ref="configured" :search="searchQuery" />
      <template v-else>
        <p v-if="live.channelsError" class="models-groups-message" role="alert">{{ t('catalog.failed') }} {{ live.channelsUpdatedAt ? t('catalog.oldData') : t('catalog.retryLogin') }}</p>
        <div v-if="live.loading && !live.channelsUpdatedAt" class="models-groups-empty" role="status">{{ t('catalog.loadingGroups') }}</div>
        <EmptyState v-else-if="!live.channels.length && !live.channelsError" :title="t('catalog.noGroups')" :description="t('catalog.confirmAccess')"><template #action><RouterLink to="/profile" class="btn btn-secondary">{{ t('catalog.account') }}</RouterLink></template></EmptyState>
        <EmptyState v-else-if="!filtered.length && live.channels.length" :title="t('catalog.noMatches')"><template #action><button class="btn btn-secondary" @click="searchQuery = ''">{{ t('catalog.clear') }}</button></template></EmptyState>
        <section v-for="(channel, index) in filtered" :key="`${channel.name}:${index}`" class="models-groups-channel">
          <header class="models-groups-channel-heading"><h2>{{ channel.name }}</h2><p v-if="channel.description">{{ channel.description }}</p></header>
          <div v-for="section in channel.platforms" :key="section.platform" class="models-groups-platform">
            <div class="models-groups-platform-heading"><strong>{{ platformLabel(section.platform) }}</strong><span>{{ t('catalog.catalogModels', visibleModels(section.supported_models).length) }}</span></div>
            <div class="models-groups-cards">
              <article v-for="group in section.groups" :key="group.id" class="models-groups-card">
                <div class="models-groups-card-title"><h3>{{ groupDisplayName(group.name, group.platform) }}</h3><span>{{ group.subscription_type === 'subscription' ? t('catalog.subscription') : group.is_exclusive ? t('catalog.exclusive') : t('catalog.metered') }}</span></div>
                <div class="models-groups-rate"><span>{{ live.rates[group.id] != null ? t('catalog.personal') : t('catalog.group') }}</span><strong>{{ live.rates[group.id] ?? group.rate_multiplier }}<small>×</small></strong></div>
                <p v-if="group.peak_rate_enabled" class="models-groups-card-note">{{ t('catalog.peak', { window: formatPeakRateWindow(group, serverTimezoneLabel(app.cachedPublicSettings?.server_utc_offset)), rate: group.peak_rate_multiplier }) }}</p>
                <RouterLink :to="{ path: '/model-plaza', query: { group: group.id } }" class="btn btn-secondary">{{ t('catalog.groupPrices') }}</RouterLink>
              </article>
            </div>
            <details v-if="visibleModels(section.supported_models).length" class="models-groups-models" open>
              <summary>{{ t('catalog.models') }}</summary>
              <p>{{ t('catalog.focusHint') }}</p>
              <div class="models-groups-model-list"><SupportedModelChip v-for="model in visibleModels(section.supported_models)" :key="`${model.platform}:${model.name}`" :model="model" pricing-key-prefix="availableChannels.pricing" :no-pricing-label="t('catalog.unavailable')" :show-platform="false" :platform-hint="section.platform" /></div>
            </details>
            <p v-else class="models-groups-card-note">{{ t('catalog.noModels') }}</p>
          </div>
        </section>
      </template>
      <footer class="models-groups-footer"><span>{{ t('catalog.accessHint') }}</span><RouterLink to="/keys">{{ t('catalog.keys') }}</RouterLink></footer>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import ConfiguredChannels from '@/components/channels/ConfiguredChannels.vue'
import SupportedModelChip from '@/components/channels/SupportedModelChip.vue'
import PricingCurrencyNote from '@/components/modelPlaza/PricingCurrencyNote.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import type { UserSupportedModel } from '@/api/channels'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'

const { t } = useI18n()
const live = useLivePricingCatalog()
const app = useAppStore()
const auth = useAuthStore()
const configured = ref<InstanceType<typeof ConfiguredChannels>>()
const searchQuery = ref('')
const isRefreshing = computed(() => auth.isAdmin ? configured.value?.loading : live.loading)
function refresh() {
  if (auth.isAdmin) configured.value?.refresh()
  else void live.refresh(true)
}
function visibleModels(models: UserSupportedModel[]) { return models.filter(model => model.name !== '__other__') }
const filtered = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return live.channels.filter(channel => !query || [channel.name, channel.description, ...channel.platforms.flatMap(section => [section.platform, ...section.groups.flatMap(group => [group.name, groupDisplayName(group.name, group.platform)]), ...visibleModels(section.supported_models).map(model => model.name)])].join(' ').toLowerCase().includes(query))
})
</script>
<style scoped>
.models-groups-workspace { display: grid; gap: 12px; }
.models-groups-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 19px; }
.models-groups-heading h1 { font-size: 24px; line-height: 31px; font-weight: 700; letter-spacing: -.025em; }
.models-groups-heading p { margin-top: 4px; max-width: 65ch; font-size: 12px; line-height: 19px; opacity: .72; }
.models-groups-actions { display: flex; flex-wrap: wrap; gap: 9px; }
.models-groups-admin-disclosure :deep(summary small) { font-size: 12px; }
.models-groups-admin-disclosure :deep(.price-visibility-provider button) { min-height: 39px; }
.models-groups-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px 19px; border: 1px solid var(--ag-rule); padding: 12px 15px; }
.models-groups-summary strong { font-size: 15px; font-weight: 600; }
.models-groups-summary p { margin-top: 7px; max-width: 65ch; font-size: 12px; line-height: 19px; opacity: .72; }
.models-groups-search { display: flex; flex-wrap: wrap; gap: 9px 19px; align-items: center; font-size: 13px; }
.models-groups-search input { width: min(100%, 400px); }
.models-groups-channel { border: 1px solid var(--ag-rule); min-width: 0; }
.models-groups-channel-heading { padding: 12px 15px; border-bottom: 1px solid var(--ag-rule); }
.models-groups-channel-heading h2 { font-size: 19px; line-height: 24px; font-weight: 700; }
.models-groups-channel-heading p { margin-top: 9px; max-width: 80ch; line-height: 1.7; font-size: 13px; overflow-wrap: anywhere; }
.models-groups-platform { display: grid; gap: 12px; padding: 12px 15px; }
.models-groups-platform + .models-groups-platform { border-top: 1px solid var(--ag-rule); }
.models-groups-platform-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 9px; font-size: 13px; }
.models-groups-platform-heading > span { opacity: .72; }
.models-groups-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 15px; }
.models-groups-card { display: grid; align-content: start; gap: 12px; min-width: 0; border: 1px solid color-mix(in srgb, var(--ag-ink) 18%, transparent); padding: 12px 15px; }
.models-groups-card-title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 7px; }
.models-groups-card-title h3 { font-size: 19px; line-height: 24px; font-weight: 650; overflow-wrap: anywhere; }
.models-groups-card-title > span { font-size: 12px; opacity: .72; }
.models-groups-rate { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-variant-numeric: tabular-nums; }
.models-groups-rate > span { font-size: 12px; opacity: .72; }
.models-groups-rate strong { font-size: 24px; line-height: 31px; }
.models-groups-rate small { margin-left: 4px; font-size: 15px; font-weight: 400; }
.models-groups-card-note { font-size: 12px; line-height: 19px; }
.models-groups-models { border-top: 1px solid color-mix(in srgb, var(--ag-ink) 18%, transparent); padding-top: 15px; min-width: 0; }
.models-groups-models summary { cursor: pointer; font-size: 13px; font-weight: 600; width: fit-content; }
.models-groups-models > p { margin-top: 9px; font-size: 12px; line-height: 19px; opacity: .72; max-width: 80ch; }
.models-groups-model-list { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 15px; overflow-wrap: anywhere; }
.models-groups-model-list :deep(.relative) { min-width: 0; max-width: 100%; }
.models-groups-model-list :deep([tabindex]) { overflow-wrap: anywhere; max-width: 100%; }
.models-groups-empty { padding: 48px 24px; border: 1px solid var(--ag-rule); text-align: center; }
.models-groups-message, .models-groups-footer { font-size: 12px; line-height: 19px; }
.models-groups-footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; border-top: 1px solid var(--ag-rule); padding-top: 15px; }
.models-groups-footer a { text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 640px) { .models-groups-heading h1 { font-size: 19px; line-height: 24px; } .models-groups-summary, .models-groups-platform, .models-groups-channel-heading { padding: 12px; } .models-groups-actions { width: 100%; } .models-groups-card { padding: 12px; } }
</style>
