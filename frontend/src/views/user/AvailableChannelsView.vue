<template>
  <AppLayout>
    <!-- Which group, at which rate, with which models. A channel is a title card; each of its groups a row of four rooms on
         the page's quarter lines; its models stand under them like credits, on the axis. -->
    <div class="models-groups-workspace ag-set" data-testid="models-groups-page" :aria-busy="Boolean(isRefreshing)">
      <RecordToolbar>
        <template #search><SearchInput v-model="searchQuery" :placeholder="t('catalog.searchHint')" /></template>
        <template #tools>
          <RouterLink to="/model-plaza" class="btn btn-secondary" :title="t('catalog.prices')"><Icon v-if="auth.isAdmin" name="priceTag" size="sm" aria-hidden="true" /><span>{{ t('catalog.prices') }}</span></RouterLink>
          <RouterLink v-if="auth.isAdmin" to="/admin/channels/pricing" class="btn btn-secondary" :title="t('catalog.manage')"><Icon name="cog" size="sm" aria-hidden="true" /><span>{{ t('catalog.manage') }}</span></RouterLink>
          <button type="button" class="btn btn-secondary" :title="t('catalog.refresh')" :aria-label="t('catalog.refresh')" :aria-busy="isRefreshing || undefined" @click="refresh"><Icon name="refresh" size="sm" :class="isRefreshing ? 'animate-spin' : ''" aria-hidden="true" /></button>
        </template>
      </RecordToolbar>
      <PricingVisibilityPanel v-if="auth.isAdmin" @changed="live.refresh(true)" />
      <ConfiguredChannels v-if="auth.isAdmin" ref="configured" :search="searchQuery" />
      <template v-else>
        <p v-if="live.channelsError && live.channelsUpdatedAt" class="models-groups-line" role="alert">{{ t('catalog.refreshError') }}</p>
        <EmptyState v-else-if="live.channelsError && !live.loading" role="alert" :title="t('catalog.loadFailed')" :description="t('catalog.retryLogin')"><template #action><button type="button" class="btn btn-secondary" @click="refresh">{{ t('catalog.reload') }}</button></template></EmptyState>
        <div v-if="live.loading && !live.channelsUpdatedAt" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('catalog.loadingGroups') }}</span></div>
        <EmptyState v-else-if="!live.channels.length && !live.channelsError" :title="t('catalog.noGroups')" :description="t('catalog.confirmAccess')"><template #action><RouterLink to="/profile" class="btn btn-secondary">{{ t('catalog.account') }}</RouterLink></template></EmptyState>
        <EmptyState v-else-if="!filtered.length && live.channels.length" :title="t('catalog.noMatches')"><template #action><button type="button" class="btn btn-secondary" @click="searchQuery = ''">{{ t('catalog.clear') }}</button></template></EmptyState>
        <SetSection v-for="(channel, index) in filtered" :key="`${channel.name}:${index}`" :title="channel.name" :level="2" bare class="models-groups-channel">
          <template #left />
          <template #right>
            <button v-if="modelCount(channel)" type="button" class="btn btn-secondary models-groups-count" :aria-expanded="!folded.has(`${channel.name}:${index}`)" :aria-controls="`${uid}-models-${index}`" @click="toggleModels(`${channel.name}:${index}`)">
              {{ t('catalog.modelCount', modelCount(channel)) }}<Icon :name="folded.has(`${channel.name}:${index}`) ? 'chevronDown' : 'chevronUp'" size="xs" aria-hidden="true" />
            </button>
          </template>
          <div :id="`${uid}-models-${index}`" class="ag-sections">
            <p v-if="channel.description" class="models-groups-line">{{ channel.description }}</p>
            <template v-for="section in channel.platforms" :key="section.platform">
              <dl v-for="group in section.groups" :key="group.id" class="ag-rooms ag-figures models-groups-group" data-pair style="--ag-rooms: 4">
                <!-- A channel's only group carries its name: it is not said twice, the room says whose models these are. -->
                <div v-if="!named(channel)"><dt>{{ t('modelPlaza.filters.platformLabel') }}</dt><dd class="models-groups-name">{{ platformLabel(section.platform) }}</dd></div>
                <div v-else><dt>{{ platformLabel(section.platform) }}</dt><dd class="models-groups-name">{{ groupDisplayName(group.name, group.platform) }}</dd></div>
                <div><dt class="sr-only">{{ t('catalog.billedBy') }}</dt><dd class="models-groups-name">{{ group.subscription_type === 'subscription' ? t('catalog.subscription') : group.is_exclusive ? t('catalog.exclusive') : t('catalog.metered') }}</dd></div>
                <div class="models-groups-rate"><dt>{{ live.rates[group.id] != null ? t('catalog.personal') : t('catalog.group') }}</dt><dd>{{ live.rates[group.id] ?? group.rate_multiplier }}×</dd><dd v-if="group.peak_rate_enabled" class="ag-figure-note">{{ t('catalog.peakShort', { window: formatPeakRateWindow(group, serverTimezoneLabel(app.cachedPublicSettings?.server_utc_offset)) }) }}</dd></div>
                <div class="models-groups-open"><dt class="sr-only">{{ t('catalog.rate') }}</dt><dd><RouterLink :to="{ path: '/model-plaza', query: { group: group.id } }" class="btn btn-secondary" :aria-label="`${t('catalog.groupPrices')} · ${groupDisplayName(group.name, group.platform)}`">{{ t('catalog.groupPrices') }}</RouterLink></dd></div>
              </dl>
              <template v-if="!folded.has(`${channel.name}:${index}`)">
                <div v-if="visibleModels(section.supported_models).length" class="models-groups-model-list" role="group" :aria-label="t('catalog.models')"><SupportedModelChip v-for="model in visibleModels(section.supported_models)" :key="`${model.platform}:${model.name}`" :model="model" pricing-key-prefix="availableChannels.pricing" :no-pricing-label="t('catalog.unavailable')" :show-platform="false" :platform-hint="section.platform" /></div>
                <p v-else class="models-groups-line">{{ t('catalog.noModels') }}</p>
              </template>
            </template>
          </div>
        </SetSection>
      </template>
      <footer class="ag-title-card models-groups-foot">
        <div class="ag-title-side"><button type="button" class="btn btn-secondary" :aria-expanded="explained" :aria-controls="`${uid}-help`" @click="explained = !explained">{{ t('catalog.help') }}</button></div>
        <PricingCurrencyNote />
        <div class="ag-title-side"><RouterLink to="/keys" class="btn btn-secondary">{{ t('catalog.keys') }}</RouterLink></div>
      </footer>
      <div v-show="explained" :id="`${uid}-help`" class="models-groups-help">
        <p>{{ t('catalog.groupHint') }}</p><p>{{ t('catalog.focusHint') }}</p><p>{{ t('catalog.accessHint') }}</p>
      </div>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import ConfiguredChannels from '@/components/channels/ConfiguredChannels.vue'
import SupportedModelChip from '@/components/channels/SupportedModelChip.vue'
import PricingCurrencyNote from '@/components/modelPlaza/PricingCurrencyNote.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import type { UserAvailableChannel, UserSupportedModel } from '@/api/channels'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'

const { t } = useI18n()
const uid = useId()
const live = useLivePricingCatalog()
const app = useAppStore()
const auth = useAuthStore()
const configured = ref<InstanceType<typeof ConfiguredChannels>>()
const searchQuery = ref('')
const explained = ref(false)
/** Channels whose model names are folded away. */
const folded = reactive(new Set<string>())
const toggleModels = (key: string) => { if (!folded.delete(key)) folded.add(key) }
const isRefreshing = computed(() => auth.isAdmin ? configured.value?.loading : live.loading)
function refresh() {
  if (auth.isAdmin) configured.value?.refresh()
  else void live.refresh(true)
}
const modelCount = (channel: UserAvailableChannel) => new Set(channel.platforms.flatMap(section => visibleModels(section.supported_models).map(model => `${model.platform || section.platform}:${model.name}`))).size
/** Whether the groups of a channel need their names: all of its rows read the same way. */
const named = (channel: UserAvailableChannel) => channel.platforms.flatMap(section => section.groups).some(group => groupDisplayName(group.name, group.platform) !== channel.name)
function visibleModels(models: UserSupportedModel[]) { return models.filter(model => model.name !== '__other__') }
const filtered = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return live.channels.filter(channel => !query || [channel.name, channel.description, ...channel.platforms.flatMap(section => [section.platform, ...section.groups.flatMap(group => [group.name, groupDisplayName(group.name, group.platform)]), ...visibleModels(section.supported_models).map(model => model.name)])].join(' ').toLowerCase().includes(query))
})
</script>
<style scoped>
:root body .models-groups-name:not(#ag):not(#ag) { font-size: var(--ag-type-title); line-height: 24px; text-wrap: balance; }
/* One height for every group, whether its name takes two lines or its rate has a peak under it. */
:root body .ag-figures.models-groups-group > div:not(#ag):not(#ag) { min-height: 104px; }
/* The way to the prices is the fourth room itself. */
:root body .ag-figures > .models-groups-open:not(#ag):not(#ag) { padding: 0; }
:root body .models-groups-open > dd:not(#ag):not(#ag) { display: grid; width: 100%; height: 100%; }
:root body .models-groups-open .btn:not(#ag) { justify-content: center; width: 100%; height: 100%; min-height: var(--ag-band); border: 0 !important; font-size: var(--ag-type-body); }
:root body .models-groups-open .btn:is(:hover, :focus-visible):not(#ag), :root body .models-groups-workspace .ag-title-side .btn:is(:hover, :focus-visible):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
:root body .models-groups-count:not(#ag) { gap: 8px; }
.models-groups-model-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 32px; padding: 16px 24px; }
:root body .models-groups-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 12px 24px; font-size: var(--ag-type-body); line-height: 24px; text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
.models-groups-help { display: grid; justify-items: center; gap: 8px; padding: 24px; text-align: center; }
:root body .models-groups-help > p:not(#ag) { max-width: 72ch; margin: 0; font-size: var(--ag-type-caption); line-height: 20px; text-wrap: balance; }
:root:lang(zh) body .models-groups-help > p:not(#ag), :root:lang(zh) body .models-groups-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .models-groups-foot > .pricing-currency { grid-row: 1; grid-column: 1 / -1; min-height: var(--ag-band); }
  .models-groups-model-list { gap: 0 24px; padding: 12px 16px; }
}
@media (max-width: 359px) { :root body .models-groups-name:not(#ag):not(#ag) { font-size: var(--ag-type-body); } }
</style>
